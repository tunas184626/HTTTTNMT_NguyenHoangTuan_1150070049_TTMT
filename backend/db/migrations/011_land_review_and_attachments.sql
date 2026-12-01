-- Preserve the original reviewer on metadata, GPS, source-link and deletion updates.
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
      if tg_op = 'INSERT' or nullif(current_setting('app.review_object_id',true),'') = new.id::text then
        new.reviewed_by := actor;
        new.reviewed_at := clock_timestamp();
      else
        new.reviewed_by := old.reviewed_by;
        new.reviewed_at := old.reviewed_at;
        if old.record_status <> 'source_reviewed' then
          raise exception 'Use the explicit source review operation' using errcode = '23514';
        end if;
      end if;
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

create table if not exists land.change_attachments (
  id uuid primary key default gen_random_uuid(),
  change_id uuid not null references land.land_changes(id) on delete restrict,
  original_name text not null check (length(original_name) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  content bytea not null check (octet_length(content) between 1 and 8388608),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid not null default land.current_actor() references public.app_users(auth_user_id),
  created_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  deleted_by uuid references public.app_users(auth_user_id),
  check ((deleted_at is null) = (deleted_by is null))
);
create index if not exists change_attachments_parent_idx on land.change_attachments(change_id,created_at) where deleted_at is null;

create or replace function land.guard_attachment() returns trigger language plpgsql as $$
declare actor uuid := land.current_actor();
begin
  if tg_op = 'DELETE' then raise exception 'Attachments must be soft deleted' using errcode='23514'; end if;
  perform 1 from land.land_changes where id=new.change_id and deleted_at is null for update;
  if not found then raise exception 'Change record is deleted or missing' using errcode='23514'; end if;
  if tg_op = 'INSERT' then
    new.created_by := actor; new.created_at := clock_timestamp();
    if new.deleted_at is not null then raise exception 'New attachment must be active' using errcode='23514'; end if;
  else
    if old.deleted_at is not null or (to_jsonb(new)-'deleted_at'-'deleted_by') is distinct from (to_jsonb(old)-'deleted_at'-'deleted_by')
      or new.deleted_at is null then raise exception 'Attachment content and identity are immutable' using errcode='23514'; end if;
    new.deleted_at := clock_timestamp(); new.deleted_by := actor;
  end if;
  if new.sha256 <> encode(digest(new.content,'sha256'),'hex') then raise exception 'Attachment hash mismatch' using errcode='23514'; end if;
  return new;
end $$;
create or replace function land.audit_attachment() returns trigger language plpgsql as $$
declare parent land.land_changes%rowtype;
begin
  update land.land_changes set version=version where id=new.change_id returning * into parent;
  insert into land.land_change_history(change_id,event_type,from_status,to_status,actor_id,note,before_record,after_record)
    values(new.change_id,case when tg_op='INSERT' then 'attachment_added' else 'attachment_removed' end,
      parent.status,parent.status,land.current_actor(),coalesce(current_setting('app.change_note',true),''),
      case when tg_op='UPDATE' then to_jsonb(old)-'content' else null end,to_jsonb(new)-'content');
  return null;
end $$;
drop trigger if exists guard_attachment on land.change_attachments;
create trigger guard_attachment before insert or update or delete on land.change_attachments for each row execute function land.guard_attachment();
drop trigger if exists audit_attachment on land.change_attachments;
create trigger audit_attachment after insert or update on land.change_attachments for each row execute function land.audit_attachment();
revoke all on land.change_attachments from public;
revoke all on function land.guard_attachment(),land.audit_attachment() from public;
do $$ declare role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('revoke all on land.change_attachments from %I',role_name);
      execute format('revoke all on function land.guard_attachment(),land.audit_attachment() from %I',role_name);
    end if;
  end loop;
end $$;
