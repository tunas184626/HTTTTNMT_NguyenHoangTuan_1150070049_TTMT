create or replace function land.guard_import_snapshot() returns trigger
language plpgsql as $$
declare batch_xid xid8;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Source/import snapshots are immutable; create a new revision' using errcode = '23514';
  end if;
  new.created_by := land.current_actor();
  new.created_at := clock_timestamp();
  if tg_table_name = 'import_batches' then
    new.created_xid := pg_current_xact_id();
  elsif tg_table_name = 'gis_features' then
    select created_xid into batch_xid from land.import_batches where id = new.batch_id;
    if batch_xid is distinct from pg_current_xact_id() then
      raise exception 'Features must be inserted in the transaction that creates their batch' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create or replace function land.check_batch_counts() returns trigger
language plpgsql as $$
declare total_count bigint; accepted_count bigint; quarantined_count bigint;
begin
  select count(*), count(*) filter (where geometry_status = 'accepted'),
    count(*) filter (where geometry_status = 'quarantined')
    into total_count, accepted_count, quarantined_count from land.gis_features where batch_id = new.id;
  if total_count <> new.input_feature_count or accepted_count <> new.accepted_feature_count
    or quarantined_count <> new.quarantined_feature_count then
    raise exception 'Batch counts do not match its stored source features' using errcode = '23514';
  end if;
  return null;
end $$;

create or replace function land.stamp_record() returns trigger
language plpgsql as $$
declare actor uuid := land.current_actor(); change_note text := coalesce(current_setting('app.change_note',true),'');
declare gps_changed boolean;
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.created_by := actor;
    new.created_at := clock_timestamp();
    if tg_table_name = 'land_changes' then
      if new.status <> 'new' then
        raise exception 'A new change record must start as new' using errcode = '23514';
      end if;
    end if;
    gps_changed := new.gps_point is not null;
  else
    if old.deleted_at is not null then
      raise exception 'Soft-deleted records cannot be edited' using errcode = '23514';
    end if;
    if new.id <> old.id then raise exception 'Record identity is immutable' using errcode = '23514'; end if;
    new.version := old.version + 1;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    gps_changed := st_asewkb(new.gps_point) is distinct from st_asewkb(old.gps_point)
      or new.gps_accuracy_m is distinct from old.gps_accuracy_m
      or new.gps_captured_at is distinct from old.gps_captured_at
      or new.gps_method is distinct from old.gps_method;
    if not gps_changed then new.gps_captured_by := old.gps_captured_by; end if;
  end if;
  new.updated_by := actor;
  new.updated_at := clock_timestamp();
  if new.gps_point is not null and gps_changed then
    new.gps_captured_by := actor;
    if new.gps_captured_at > clock_timestamp() + interval '1 minute' then
      raise exception 'GPS capture time cannot be in the future' using errcode = '23514';
    end if;
  end if;
  if tg_table_name = 'land_objects' then
    if new.record_status = 'source_reviewed' then
      new.reviewed_by := actor;
      new.reviewed_at := clock_timestamp();
    else
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
  else
    if new.observed_at > clock_timestamp() + interval '1 minute' then
      raise exception 'Observation time cannot be in the future' using errcode = '23514';
    end if;
    if new.assigned_to is not null and not exists (
      select 1 from public.app_users where auth_user_id = new.assigned_to and active
    ) then raise exception 'Assignee must be active' using errcode = '23514'; end if;
    if new.land_id is not null then
      perform 1 from land.land_objects where id = new.land_id for update;
      if (tg_op = 'INSERT' or new.land_id is distinct from old.land_id) and exists (
        select 1 from land.land_objects where id = new.land_id and deleted_at is not null
      ) then raise exception 'Cannot link a new change to a deleted land record' using errcode = '23514'; end if;
    end if;
    if tg_op = 'UPDATE' and new.status <> old.status then
      if not ((old.status = 'new' and new.status = 'in_progress')
        or (old.status = 'in_progress' and new.status in ('new','resolved'))
        or (old.status = 'resolved' and new.status = 'in_progress')) then
        raise exception 'Invalid land change status transition' using errcode = '23514';
      end if;
      if (new.status = 'resolved' or old.status = 'resolved') and btrim(change_note) = '' then
        raise exception 'Resolution/reopening requires an explicit transaction note' using errcode = '23514';
      end if;
      if new.status = 'resolved' then
        new.resolution_note := change_note;
        new.resolved_at := clock_timestamp();
      else
        new.resolution_note := '';
        new.resolved_at := null;
      end if;
    elsif tg_op = 'UPDATE' then
      new.resolution_note := old.resolution_note;
      new.resolved_at := old.resolved_at;
    end if;
  end if;
  return new;
end $$;

create or replace function land.guard_source_link() returns trigger
language plpgsql as $$
declare actor uuid := land.current_actor(); target_id uuid; feature land.gis_features%rowtype;
begin
  target_id := case when tg_op = 'DELETE' then old.land_id else new.land_id end;
  perform 1 from land.land_objects where id = target_id for update;
  if exists (select 1 from land.land_objects where id = target_id and deleted_at is not null) then
    raise exception 'Cannot change sources on a deleted land record' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' and (new.land_id, new.feature_id, new.relation_role)
    is distinct from (old.land_id, old.feature_id, old.relation_role) then
    raise exception 'Replace a source link explicitly instead of changing its identity' using errcode = '23514';
  end if;
  select * into feature from land.gis_features where id = new.feature_id;
  if not found or feature.geometry_status <> 'accepted' or feature.cad_space <> 'model'
    or feature.disposition = 'excluded' then
    raise exception 'Source must be an accepted, non-excluded model-space feature' using errcode = '23514';
  end if;
  new.created_by := case when tg_op = 'INSERT' then actor else old.created_by end;
  new.created_at := case when tg_op = 'INSERT' then clock_timestamp() else old.created_at end;
  if new.is_reviewed then
    new.reviewed_by := actor;
    new.reviewed_at := clock_timestamp();
  else
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end $$;

create or replace function land.check_object_sources() returns trigger
language plpgsql as $$
declare target_id uuid; target land.land_objects%rowtype;
begin
  if tg_table_name = 'land_objects' then target_id := new.id;
  elsif tg_op = 'DELETE' then target_id := old.land_id;
  else target_id := new.land_id;
  end if;
  select * into target from land.land_objects where id = target_id;
  if not found then return null; end if;
  if not exists (select 1 from land.land_object_sources where land_id = target_id) then
    raise exception 'Every active land record requires source provenance' using errcode = '23514';
  end if;
  if target.record_status = 'source_reviewed' and not exists (
    select 1 from land.land_object_sources where land_id = target_id and is_reviewed
      and relation_role = case when target.geometry_role = 'site_extent' then 'boundary' else 'location' end
  ) then
    raise exception 'A reviewed land record requires a reviewed source matching its geometry role' using errcode = '23514';
  end if;
  return null;
end $$;

create or replace function land.audit_record() returns trigger
language plpgsql as $$
declare previous jsonb; event text; note text := coalesce(current_setting('app.change_note',true),'');
begin
  if tg_op = 'UPDATE' then previous := to_jsonb(old); end if;
  event := case when tg_op = 'INSERT' then 'created'
    when old.deleted_at is null and new.deleted_at is not null then 'soft_deleted' else 'updated' end;
  if tg_table_name = 'land_objects' then
    insert into land.land_object_history (land_id,event_type,actor_id,note,before_record,after_record)
      values (new.id,event,new.updated_by,note,previous,to_jsonb(new));
  else
    if tg_op = 'UPDATE' and new.status <> old.status then event := 'status_changed'; end if;
    insert into land.land_change_history (change_id,event_type,from_status,to_status,actor_id,note,before_record,after_record)
      values (new.id,event,case when tg_op = 'UPDATE' then old.status else null end,
        new.status,new.updated_by,note,previous,to_jsonb(new));
  end if;
  return null;
end $$;

create or replace function land.audit_source_link() returns trigger
language plpgsql as $$
declare target_id uuid := case when tg_op = 'DELETE' then old.land_id else new.land_id end;
begin
  -- Bump the parent version so concurrent API edits can detect provenance changes.
  update land.land_objects set version = version where id = target_id and deleted_at is null;
  insert into land.land_object_history (land_id,event_type,actor_id,note,before_record,after_record)
    values (target_id,'source_link_' || lower(tg_op),land.current_actor(),
      coalesce(current_setting('app.change_note',true),''),
      case when tg_op <> 'INSERT' then to_jsonb(old) else null end,
      case when tg_op <> 'DELETE' then to_jsonb(new) else null end);
  return null;
end $$;

create or replace function land.guard_history() returns trigger
language plpgsql as $$
begin
  if tg_op <> 'INSERT' or pg_trigger_depth() < 2 then
    raise exception 'History is append-only and written by record triggers' using errcode = '23514';
  end if;
  return new;
end $$;
create or replace function land.reject_removal() returns trigger
language plpgsql as $$
begin
  raise exception 'Use soft deletion; source snapshots and audit history must be retained' using errcode = '23514';
end $$;

do $$
declare table_name text;
begin
  foreach table_name in array array['gis_sources','import_batches','gis_features'] loop
    execute format('drop trigger if exists guard_snapshot on land.%I',table_name);
    execute format('create trigger guard_snapshot before insert or update or delete on land.%I for each row execute function land.guard_import_snapshot()',table_name);
  end loop;
  foreach table_name in array array['land_objects','land_changes'] loop
    execute format('drop trigger if exists stamp_record on land.%I',table_name);
    execute format('create trigger stamp_record before insert or update on land.%I for each row execute function land.stamp_record()',table_name);
    execute format('drop trigger if exists audit_record on land.%I',table_name);
    execute format('create trigger audit_record after insert or update on land.%I for each row execute function land.audit_record()',table_name);
    execute format('drop trigger if exists reject_delete on land.%I',table_name);
    execute format('create trigger reject_delete before delete on land.%I for each row execute function land.reject_removal()',table_name);
  end loop;
  foreach table_name in array array['land_object_history','land_change_history'] loop
    execute format('drop trigger if exists guard_history on land.%I',table_name);
    execute format('create trigger guard_history before insert or update or delete on land.%I for each row execute function land.guard_history()',table_name);
  end loop;
  foreach table_name in array array['gis_sources','import_batches','gis_features','land_objects','land_changes','land_object_sources','land_object_history','land_change_history'] loop
    execute format('drop trigger if exists reject_truncate on land.%I',table_name);
    execute format('create trigger reject_truncate before truncate on land.%I for each statement execute function land.reject_removal()',table_name);
  end loop;
end $$;

drop trigger if exists verify_batch_counts on land.import_batches;
create constraint trigger verify_batch_counts after insert on land.import_batches
  deferrable initially deferred for each row execute function land.check_batch_counts();
drop trigger if exists guard_source_link on land.land_object_sources;
create trigger guard_source_link before insert or update or delete on land.land_object_sources
  for each row execute function land.guard_source_link();
drop trigger if exists audit_source_link on land.land_object_sources;
create trigger audit_source_link after insert or update or delete on land.land_object_sources
  for each row execute function land.audit_source_link();
drop trigger if exists verify_object_sources on land.land_objects;
create constraint trigger verify_object_sources after insert or update on land.land_objects
  deferrable initially deferred for each row execute function land.check_object_sources();
drop trigger if exists verify_source_links on land.land_object_sources;
create constraint trigger verify_source_links after insert or update or delete on land.land_object_sources
  deferrable initially deferred for each row execute function land.check_object_sources();

revoke all on all tables in schema land from public;
revoke all on all sequences in schema land from public;
revoke all on all functions in schema land from public;
do $$
declare role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on schema land from %I',role_name);
      execute format('revoke all on all tables in schema land from %I',role_name);
      execute format('revoke all on all sequences in schema land from %I',role_name);
      execute format('revoke all on all functions in schema land from %I',role_name);
    end if;
  end loop;
end $$;
