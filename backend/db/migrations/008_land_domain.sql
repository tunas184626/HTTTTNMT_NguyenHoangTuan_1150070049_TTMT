-- Land module is deliberately separate from the inherited public.assets/incidents.
create schema if not exists land;
revoke all on schema land from public;

create or replace function land.current_actor() returns uuid
language plpgsql stable as $$
declare actor uuid;
begin
  actor := nullif(current_setting('app.actor_id', true), '')::uuid;
  if actor is null or not exists (
    select 1 from public.app_users where auth_user_id = actor and active
  ) then
    raise exception 'An active, authenticated app.actor_id is required' using errcode = '28000';
  end if;
  return actor;
end $$;

create or replace function land.valid_cad_geometry(g geometry) returns boolean
language sql immutable strict as $$
  select st_srid(g) = 0 and st_ndims(g) = 2 and not st_isempty(g) and st_isvalid(g)
    and st_xmin(box3d(g)) > '-Infinity'::float8 and st_xmax(box3d(g)) < 'Infinity'::float8
    and st_ymin(box3d(g)) > '-Infinity'::float8 and st_ymax(box3d(g)) < 'Infinity'::float8
$$;

create table if not exists land.object_types (code text primary key, label text not null);
create table if not exists land.current_uses (code text primary key, label text not null);
create table if not exists land.change_types (code text primary key, label text not null);
insert into land.object_types values
  ('facility_site','Khu đất/công trình cấp nước'),
  ('water_surface_site','Khu hồ/mặt nước'),
  ('infrastructure_site','Khu đất/công trình hạ tầng, thủy lợi'),
  ('unclassified_site','Khu vực chờ xác minh') on conflict do nothing;
insert into land.current_uses values
  ('water_supply','Phục vụ cấp nước'),('water_storage','Hồ/trữ nước'),
  ('irrigation','Thủy lợi'),('other','Mục đích khác'),('unknown','Chưa xác định') on conflict do nothing;
insert into land.change_types values
  ('observed_use_change','Thay đổi hiện trạng sử dụng'),
  ('boundary_discrepancy','Chênh lệch ranh giới cần kiểm tra'),
  ('construction_activity','Hoạt động xây dựng hoặc cải tạo'),
  ('boundary_impact','Tác động tại ranh giới hoặc khu vực quản lý'),
  ('surface_condition_change','Thay đổi bề mặt hoặc cảnh quan'),
  ('needs_verification','Cần xác minh thông tin') on conflict do nothing;

create table if not exists land.cad_spaces (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (btrim(code) <> ''),
  name text not null check (btrim(name) <> ''),
  crs_status text not null default 'CRS_UNCONFIRMED' check (crs_status = 'CRS_UNCONFIRMED'),
  srid integer not null default 0 check (srid = 0),
  unit text not null default 'unknown' check (unit = 'unknown'),
  notes text not null default ''
);
insert into land.cad_spaces (code, name) values
  ('cad_base','Không gian CAD BIWASE'),('main_works','Không gian CAD HTCN PMV'),
  ('irrigation','Không gian CAD thủy lợi') on conflict (code) do nothing;

create table if not exists land.gis_sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (btrim(code) <> ''),
  name text not null check (btrim(name) <> ''),
  original_filename text not null check (btrim(original_filename) <> ''),
  cad_space_id uuid not null references land.cad_spaces(id) on delete restrict,
  is_simulated boolean not null default false,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_by uuid not null default land.current_actor() references public.app_users(auth_user_id),
  created_at timestamptz not null default now(),
  unique (id, cad_space_id, is_simulated)
);

-- One batch is one QGIS export snapshot plus its exact import recipe.
-- Insert batch and all features atomically; counts are checked at commit.
create table if not exists land.import_batches (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null,
  cad_space_id uuid not null,
  is_simulated boolean not null default false,
  input_filename text not null check (btrim(input_filename) <> ''),
  input_sha256 text not null check (input_sha256 ~ '^[0-9a-f]{64}$'),
  recipe_version text not null check (btrim(recipe_version) <> ''),
  coordinate_input text not null check (coordinate_input in ('raw_qgis','restored_normalized_cad')),
  restore_offset_x double precision,
  restore_offset_y double precision,
  input_feature_count integer not null check (input_feature_count >= 0),
  accepted_feature_count integer not null check (accepted_feature_count >= 0),
  quarantined_feature_count integer not null check (quarantined_feature_count >= 0),
  created_xid xid8 not null default pg_current_xact_id(),
  created_by uuid not null default land.current_actor() references public.app_users(auth_user_id),
  created_at timestamptz not null default now(),
  foreign key (source_id, cad_space_id, is_simulated)
    references land.gis_sources(id, cad_space_id, is_simulated) on delete restrict,
  unique (source_id, input_filename, input_sha256, recipe_version),
  unique (id, cad_space_id, is_simulated),
  check (input_feature_count = accepted_feature_count + quarantined_feature_count),
  check ((coordinate_input = 'raw_qgis' and restore_offset_x is null and restore_offset_y is null)
    or (coordinate_input = 'restored_normalized_cad'
      and restore_offset_x is not null and restore_offset_y is not null
      and restore_offset_x > '-Infinity'::float8 and restore_offset_x < 'Infinity'::float8
      and restore_offset_y > '-Infinity'::float8 and restore_offset_y < 'Infinity'::float8))
);

create table if not exists land.gis_features (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  cad_space_id uuid not null,
  is_simulated boolean not null default false,
  source_feature_key text not null check (btrim(source_feature_key) <> ''),
  source_entity_handle text,
  cad_layer text not null check (btrim(cad_layer) <> ''),
  cad_entity_type text not null check (btrim(cad_entity_type) <> ''),
  cad_space text not null check (cad_space in ('model','paper','unknown')),
  disposition text not null default 'reference_only' check (disposition in ('reference_only','candidate','excluded')),
  raw_geometry jsonb not null check (jsonb_typeof(raw_geometry) = 'object'),
  raw_properties jsonb not null default '{}'::jsonb check (jsonb_typeof(raw_properties) = 'object'),
  geometry_status text not null check (geometry_status in ('accepted','quarantined')),
  quarantine_reason text,
  geom_cad geometry(Geometry, 0),
  created_by uuid not null default land.current_actor() references public.app_users(auth_user_id),
  created_at timestamptz not null default now(),
  foreign key (batch_id, cad_space_id, is_simulated)
    references land.import_batches(id, cad_space_id, is_simulated) on delete restrict,
  unique (batch_id, source_feature_key),
  unique (id, cad_space_id, is_simulated),
  check ((geometry_status = 'accepted' and geom_cad is not null
      and land.valid_cad_geometry(geom_cad) and quarantine_reason is null)
    or (geometry_status = 'quarantined' and geom_cad is null
      and quarantine_reason is not null and btrim(quarantine_reason) <> '')),
  check (cad_space = 'model' or disposition = 'excluded')
);

create sequence if not exists land.land_object_code_sequence;
create sequence if not exists land.land_change_code_sequence;

create table if not exists land.land_objects (
  id uuid primary key default gen_random_uuid(),
  land_code text not null unique check (btrim(land_code) <> ''),
  name text not null check (btrim(name) <> ''),
  object_type text not null references land.object_types(code),
  current_use text not null default 'unknown' references land.current_uses(code),
  record_status text not null default 'draft' check (record_status in ('draft','pending_review','source_reviewed','archived')),
  description text not null default '',
  address_note text not null default '',
  locality_label text not null default '',
  managing_organization text not null default '',
  cad_space_id uuid not null references land.cad_spaces(id),
  is_simulated boolean not null default false,
  geometry_role text not null check (geometry_role in ('representative_location','site_extent')),
  geom_cad geometry(Geometry, 0) not null check (land.valid_cad_geometry(geom_cad)),
  declared_area_m2 numeric check (declared_area_m2 > 0 and declared_area_m2 < 'Infinity'::numeric),
  area_source text,
  area_source_date date,
  reviewed_by uuid references public.app_users(auth_user_id),
  reviewed_at timestamptz,
  review_note text not null default '',
  gps_point geometry(Point,4326),
  gps_accuracy_m double precision,
  gps_captured_at timestamptz,
  gps_captured_by uuid references public.app_users(auth_user_id),
  gps_method text check (gps_method in ('browser_geolocation','field_device')),
  version integer not null default 1 check (version > 0),
  created_by uuid not null references public.app_users(auth_user_id),
  updated_by uuid not null references public.app_users(auth_user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, cad_space_id, is_simulated),
  check ((geometry_role = 'representative_location' and geometrytype(geom_cad) = 'POINT')
    or (geometry_role = 'site_extent' and geometrytype(geom_cad) in ('POLYGON','MULTIPOLYGON'))),
  check (object_type <> 'unclassified_site' or record_status in ('draft','pending_review','archived')),
  check (declared_area_m2 is null or (area_source is not null and btrim(area_source) <> '')),
  check (record_status <> 'source_reviewed' or
    (reviewed_by is not null and reviewed_at is not null and btrim(review_note) <> '')),
  check ((gps_point is null and gps_accuracy_m is null and gps_captured_at is null
      and gps_captured_by is null and gps_method is null)
    or (gps_point is not null and gps_accuracy_m is not null and gps_captured_at is not null
      and gps_captured_by is not null and gps_method is not null
      and st_srid(gps_point) = 4326 and st_ndims(gps_point) = 2 and not st_isempty(gps_point)
      and st_x(gps_point) between -180 and 180 and st_y(gps_point) between -90 and 90
      and gps_accuracy_m >= 0 and gps_accuracy_m < 'Infinity'::float8))
);

alter table land.land_objects alter column land_code
  set default ('KD-' || nextval('land.land_object_code_sequence')::text);

create table if not exists land.land_object_sources (
  land_id uuid not null,
  feature_id uuid not null,
  cad_space_id uuid not null,
  is_simulated boolean not null default false,
  relation_role text not null check (relation_role in ('location','boundary','context')),
  is_reviewed boolean not null default false,
  review_note text not null default '',
  reviewed_by uuid references public.app_users(auth_user_id),
  reviewed_at timestamptz,
  created_by uuid not null default land.current_actor() references public.app_users(auth_user_id),
  created_at timestamptz not null default now(),
  primary key (land_id, feature_id, relation_role),
  foreign key (land_id, cad_space_id, is_simulated)
    references land.land_objects(id, cad_space_id, is_simulated) on delete restrict,
  foreign key (feature_id, cad_space_id, is_simulated)
    references land.gis_features(id, cad_space_id, is_simulated) on delete restrict,
  check (not is_reviewed or (reviewed_by is not null and reviewed_at is not null and btrim(review_note) <> ''))
);

create table if not exists land.land_changes (
  id uuid primary key default gen_random_uuid(),
  change_code text not null unique check (btrim(change_code) <> ''),
  land_id uuid,
  cad_space_id uuid not null references land.cad_spaces(id),
  is_simulated boolean not null default false,
  title text not null check (btrim(title) <> ''),
  change_type text not null references land.change_types(code),
  priority text not null check (priority in ('low','medium','high')),
  status text not null default 'new' check (status in ('new','in_progress','resolved')),
  description text not null check (btrim(description) <> ''),
  observed_at timestamptz not null,
  geom_cad geometry(Geometry,0) not null check (land.valid_cad_geometry(geom_cad)
    and geometrytype(geom_cad) in ('POINT','POLYGON','MULTIPOLYGON')),
  assigned_to uuid references public.app_users(auth_user_id),
  resolution_note text not null default '',
  resolved_at timestamptz,
  gps_point geometry(Point,4326),
  gps_accuracy_m double precision,
  gps_captured_at timestamptz,
  gps_captured_by uuid references public.app_users(auth_user_id),
  gps_method text check (gps_method in ('browser_geolocation','field_device')),
  version integer not null default 1 check (version > 0),
  created_by uuid not null references public.app_users(auth_user_id),
  updated_by uuid not null references public.app_users(auth_user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (land_id, cad_space_id, is_simulated)
    references land.land_objects(id, cad_space_id, is_simulated) on delete restrict,
  check (status = 'new' or assigned_to is not null),
  check ((status = 'resolved' and resolved_at is not null and btrim(resolution_note) <> '')
    or (status <> 'resolved' and resolved_at is null and resolution_note = '')),
  check ((gps_point is null and gps_accuracy_m is null and gps_captured_at is null
      and gps_captured_by is null and gps_method is null)
    or (gps_point is not null and gps_accuracy_m is not null and gps_captured_at is not null
      and gps_captured_by is not null and gps_method is not null
      and st_srid(gps_point) = 4326 and st_ndims(gps_point) = 2 and not st_isempty(gps_point)
      and st_x(gps_point) between -180 and 180 and st_y(gps_point) between -90 and 90
      and gps_accuracy_m >= 0 and gps_accuracy_m < 'Infinity'::float8))
);

alter table land.land_changes alter column change_code
  set default ('BD-' || nextval('land.land_change_code_sequence')::text);

create table if not exists land.land_object_history (
  id bigint generated always as identity primary key,
  land_id uuid not null references land.land_objects(id) on delete restrict,
  event_type text not null,
  actor_id uuid not null references public.app_users(auth_user_id),
  note text not null default '',
  before_record jsonb,
  after_record jsonb,
  occurred_at timestamptz not null default now()
);
create table if not exists land.land_change_history (
  id bigint generated always as identity primary key,
  change_id uuid not null references land.land_changes(id) on delete restrict,
  event_type text not null,
  from_status text,
  to_status text not null,
  actor_id uuid not null references public.app_users(auth_user_id),
  note text not null default '',
  before_record jsonb,
  after_record jsonb not null,
  occurred_at timestamptz not null default now()
);

create index if not exists gis_features_space_geom_idx on land.gis_features using gist (geom_cad) where geometry_status = 'accepted';
create index if not exists gis_features_space_layer_idx on land.gis_features (cad_space_id, cad_layer);
create index if not exists gis_features_batch_idx on land.gis_features (batch_id);
create index if not exists land_objects_geom_idx on land.land_objects using gist (geom_cad) where deleted_at is null;
create index if not exists land_objects_space_status_idx on land.land_objects (cad_space_id, record_status) where deleted_at is null;
create index if not exists land_objects_gps_idx on land.land_objects using gist ((gps_point::geography)) where gps_point is not null and deleted_at is null;
create index if not exists land_object_sources_feature_idx on land.land_object_sources (feature_id);
create index if not exists land_changes_geom_idx on land.land_changes using gist (geom_cad) where deleted_at is null;
create index if not exists land_changes_gps_idx on land.land_changes using gist ((gps_point::geography)) where gps_point is not null and deleted_at is null;
create index if not exists land_changes_queue_idx on land.land_changes (cad_space_id, status, priority, observed_at desc) where deleted_at is null;
create index if not exists land_changes_land_idx on land.land_changes (land_id) where deleted_at is null;
create index if not exists land_object_history_land_idx on land.land_object_history (land_id, id);
create index if not exists land_change_history_change_idx on land.land_change_history (change_id, id);
