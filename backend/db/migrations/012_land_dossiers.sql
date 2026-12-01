create index if not exists land_source_feature_idx on land.land_object_sources(feature_id,land_id);
create index if not exists land_object_type_use_idx on land.land_objects(cad_space_id,is_simulated,object_type,current_use) where deleted_at is null;

create table if not exists land.object_attachments (
  id uuid primary key default gen_random_uuid(),
  land_id uuid not null references land.land_objects(id) on delete restrict,
  original_name text not null check(length(original_name) between 1 and 255),
  mime_type text not null check(mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  content bytea not null check(octet_length(content) between 1 and 8388608),
  sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid not null default land.current_actor() references public.app_users(auth_user_id),
  created_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz, deleted_by uuid references public.app_users(auth_user_id),
  check((deleted_at is null) = (deleted_by is null))
);
create index if not exists object_attachments_parent_idx on land.object_attachments(land_id,created_at) where deleted_at is null;
create or replace function land.guard_object_attachment() returns trigger language plpgsql as $$
declare actor uuid := land.current_actor();
begin
  if tg_op='DELETE' then raise exception 'Use soft deletion' using errcode='23514'; end if;
  perform 1 from land.land_objects where id=new.land_id and deleted_at is null for update;
  if not found then raise exception 'Land record is missing or deleted' using errcode='23514'; end if;
  if tg_op='INSERT' then
    new.created_by:=actor; new.created_at:=clock_timestamp();
    if new.deleted_at is not null then raise exception 'New attachment must be active' using errcode='23514'; end if;
  else
    if old.deleted_at is not null or new.deleted_at is null or
      (to_jsonb(new)-'deleted_at'-'deleted_by') is distinct from (to_jsonb(old)-'deleted_at'-'deleted_by') then
      raise exception 'Attachment content and identity are immutable' using errcode='23514';
    end if;
    new.deleted_at:=clock_timestamp(); new.deleted_by:=actor;
  end if;
  if new.sha256<>encode(digest(new.content,'sha256'),'hex') then raise exception 'Attachment hash mismatch' using errcode='23514'; end if;
  return new;
end $$;
create or replace function land.audit_object_attachment() returns trigger language plpgsql as $$
begin
  update land.land_objects set version=version where id=new.land_id;
  insert into land.land_object_history(land_id,event_type,actor_id,note,before_record,after_record)
    values(new.land_id,case when tg_op='INSERT' then 'attachment_added' else 'attachment_removed' end,
      land.current_actor(),coalesce(current_setting('app.change_note',true),''),
      case when tg_op='UPDATE' then to_jsonb(old)-'content' else null end,to_jsonb(new)-'content');
  return null;
end $$;
drop trigger if exists guard_object_attachment on land.object_attachments;
create trigger guard_object_attachment before insert or update or delete on land.object_attachments for each row execute function land.guard_object_attachment();
drop trigger if exists audit_object_attachment on land.object_attachments;
create trigger audit_object_attachment after insert or update on land.object_attachments for each row execute function land.audit_object_attachment();
drop trigger if exists guard_object_attachment_truncate on land.object_attachments;
create trigger guard_object_attachment_truncate before truncate on land.object_attachments for each statement execute function land.reject_removal();
revoke all on land.object_attachments from public;
revoke all on function land.guard_object_attachment(),land.audit_object_attachment() from public;
do $$ declare role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('revoke all on land.object_attachments from %I',role_name);
      execute format('revoke all on function land.guard_object_attachment(),land.audit_object_attachment() from %I',role_name);
    end if;
  end loop;
end $$;
