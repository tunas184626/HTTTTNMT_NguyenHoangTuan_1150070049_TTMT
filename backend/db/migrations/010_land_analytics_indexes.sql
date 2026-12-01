create index if not exists land_changes_observed_idx
  on land.land_changes (cad_space_id,is_simulated,observed_at) where deleted_at is null;
create index if not exists land_changes_gps_geometry_idx
  on land.land_changes using gist (gps_point) where gps_point is not null and deleted_at is null;
create index if not exists land_objects_gps_geometry_idx
  on land.land_objects using gist (gps_point) where gps_point is not null and deleted_at is null;
create index if not exists land_batches_latest_idx
  on land.import_batches (cad_space_id,is_simulated,input_filename,created_at desc,id desc);
