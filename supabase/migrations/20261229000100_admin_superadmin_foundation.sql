-- Admin & Super Admin foundation.
-- This migration is intentionally additive: it does not change existing branch login,
-- branch RLS policies, production data, or branch deletion behavior.

create table if not exists private.platform_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null,
  role text not null check (role in ('admin', 'super_admin')),
  is_active boolean not null default true,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_accounts_username_normalized check (
    username = lower(trim(username)) and length(username) between 3 and 64
  )
);

create unique index if not exists platform_accounts_username_uidx
  on private.platform_accounts (username);

create table if not exists private.admin_cabang_access (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references private.platform_accounts(user_id) on delete cascade,
  cabang_id uuid not null references public.cabang(id) on delete cascade,
  assigned_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint admin_cabang_access_unique unique (admin_user_id, cabang_id)
);

create index if not exists admin_cabang_access_cabang_idx
  on private.admin_cabang_access (cabang_id);

create table if not exists private.admin_permissions (
  admin_user_id uuid primary key references private.platform_accounts(user_id) on delete cascade,
  view_reports boolean not null default true,
  manage_branch_profile boolean not null default true,
  manage_branch_account boolean not null default true,
  manage_branch_settings boolean not null default true,
  manage_whatsapp boolean not null default true,
  delete_branch boolean not null default true,
  updated_by uuid null references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists private.platform_activity_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid null references auth.users(id) on delete set null,
  actor_role text not null check (actor_role in ('admin', 'super_admin')),
  action text not null,
  target_branch_id uuid null,
  target_branch_name text null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists platform_activity_logs_created_idx
  on private.platform_activity_logs (created_at desc);
create index if not exists platform_activity_logs_actor_idx
  on private.platform_activity_logs (actor_user_id, created_at desc);
create index if not exists platform_activity_logs_branch_idx
  on private.platform_activity_logs (target_branch_id, created_at desc);

alter table private.platform_accounts enable row level security;
alter table private.admin_cabang_access enable row level security;
alter table private.admin_permissions enable row level security;
alter table private.platform_activity_logs enable row level security;

-- These tables are managed only by the trusted branch-access Edge Function
-- using the service-role client. Browser clients receive no direct table access.
revoke all on table
  private.platform_accounts,
  private.admin_cabang_access,
  private.admin_permissions,
  private.platform_activity_logs
from public, anon, authenticated;

grant usage on schema private to service_role;
grant all on table
  private.platform_accounts,
  private.admin_cabang_access,
  private.admin_permissions,
  private.platform_activity_logs
to service_role;
grant usage, select on sequence private.platform_activity_logs_id_seq to service_role;

comment on table private.platform_accounts is
  'Private platform-level Admin and Super Admin identities; separate from public.app_users branch roles.';
comment on table private.admin_cabang_access is
  'Branch assignments limiting each Admin to explicitly assigned branches. Super Admin has global scope.';
comment on table private.admin_permissions is
  'Per-Admin management capabilities; branch scope is additionally enforced by admin_cabang_access.';
comment on table private.platform_activity_logs is
  'Security audit trail. Branch IDs and names are snapshots so deletion does not erase the audit event.';


-- Narrow service-role-only lookup used by the existing login Edge Function.
-- The private schema does not need to be exposed through the browser Data API.
create or replace function public.platform_account_for_login(p_username text)
returns table(user_id uuid, username text, display_name text, role text, is_active boolean)
language sql
security definer
set search_path = ''
as $$
  select a.user_id, a.username, a.display_name, a.role, a.is_active
  from private.platform_accounts a
  where a.username = lower(trim(p_username))
  limit 1;
$$;

revoke all on function public.platform_account_for_login(text) from public, anon, authenticated;
grant execute on function public.platform_account_for_login(text) to service_role;


create or replace function public.platform_account_by_user(p_user_id uuid)
returns jsonb language sql security definer set search_path=''
as $$
  select to_jsonb(a) from private.platform_accounts a where a.user_id=p_user_id limit 1;
$$;

create or replace function public.platform_context_for_user(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare a private.platform_accounts%rowtype; p jsonb; b jsonb; admins jsonb;
begin
  select * into a from private.platform_accounts where user_id=p_user_id and is_active=true;
  if not found then raise exception 'Akses platform tidak aktif'; end if;
  select to_jsonb(x) into p from private.admin_permissions x where x.admin_user_id=p_user_id;
  if a.role='super_admin' then
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'kode',c.kode,'nama',c.nama,'aktif',c.aktif,'pengelola_nama',c.pengelola_nama,'pengelola_nip',c.pengelola_nip) order by c.nama),'[]'::jsonb) into b from public.cabang c;
    select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'username',x.username,'display_name',x.display_name,'is_active',x.is_active,'created_at',x.created_at) order by x.display_name),'[]'::jsonb) into admins from private.platform_accounts x where x.role='admin';
  else
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'kode',c.kode,'nama',c.nama,'aktif',c.aktif) order by c.nama),'[]'::jsonb) into b from public.cabang c join private.admin_cabang_access x on x.cabang_id=c.id where x.admin_user_id=p_user_id;
    admins='[]'::jsonb;
  end if;
  return jsonb_build_object('account',jsonb_build_object('user_id',a.user_id,'username',a.username,'display_name',a.display_name,'role',a.role,'is_active',a.is_active),'permissions',coalesce(p,'{}'::jsonb),'branches',coalesce(b,'[]'::jsonb),'admins',coalesce(admins,'[]'::jsonb));
end;
$$;

create or replace function public.platform_admin_details(p_admin_user_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare ids jsonb; p jsonb;
begin
  if not exists(select 1 from private.platform_accounts where user_id=p_admin_user_id and role='admin') then
    raise exception 'Akun Admin tidak ditemukan';
  end if;
  select coalesce(jsonb_agg(cabang_id),'[]'::jsonb) into ids from private.admin_cabang_access where admin_user_id=p_admin_user_id;
  select to_jsonb(x) into p from private.admin_permissions x where x.admin_user_id=p_admin_user_id;
  return jsonb_build_object('branch_ids',coalesce(ids,'[]'::jsonb),'permissions',coalesce(p,'{}'::jsonb));
end;
$$;

create or replace function public.platform_create_admin_record(p_user_id uuid,p_username text,p_display_name text,p_created_by uuid,p_branch_ids uuid[])
returns void language plpgsql security definer set search_path=''
as $$
begin
  if exists(select 1 from private.platform_accounts where username=lower(trim(p_username))) then raise exception 'Username sudah digunakan'; end if;
  if cardinality(coalesce(p_branch_ids,'{}'::uuid[])) <> (select count(*) from public.cabang where id=any(coalesce(p_branch_ids,'{}'::uuid[]))) then raise exception 'Cabang tidak valid'; end if;
  insert into private.platform_accounts(user_id,username,display_name,role,is_active,created_by)
  values(p_user_id,lower(trim(p_username)),trim(p_display_name),'admin',true,p_created_by);
  insert into private.admin_permissions(admin_user_id,updated_by) values(p_user_id,p_created_by);
  insert into private.admin_cabang_access(admin_user_id,cabang_id,assigned_by)
  select p_user_id,x,p_created_by from unnest(coalesce(p_branch_ids,'{}'::uuid[])) x;
  insert into private.platform_activity_logs(actor_user_id,actor_role,action,details)
  values(p_created_by,'super_admin','create_admin',jsonb_build_object('username',lower(trim(p_username)),'branch_count',cardinality(coalesce(p_branch_ids,'{}'::uuid[]))));
end;
$$;

create or replace function public.platform_update_admin_access(p_actor_id uuid,p_admin_user_id uuid,p_branch_ids uuid[],p_permissions jsonb)
returns void language plpgsql security definer set search_path=''
as $$
declare k text;
begin
  if not exists(select 1 from private.platform_accounts where user_id=p_admin_user_id and role='admin') then raise exception 'Akun Admin tidak ditemukan'; end if;
  if cardinality(coalesce(p_branch_ids,'{}'::uuid[])) <> (select count(*) from public.cabang where id=any(coalesce(p_branch_ids,'{}'::uuid[]))) then raise exception 'Cabang tidak valid'; end if;
  delete from private.admin_cabang_access where admin_user_id=p_admin_user_id;
  insert into private.admin_cabang_access(admin_user_id,cabang_id,assigned_by)
  select p_admin_user_id,x,p_actor_id from unnest(coalesce(p_branch_ids,'{}'::uuid[])) x;
  update private.admin_permissions set
    view_reports=coalesce((p_permissions->>'view_reports')::boolean,view_reports),
    manage_branch_profile=coalesce((p_permissions->>'manage_branch_profile')::boolean,manage_branch_profile),
    manage_branch_account=coalesce((p_permissions->>'manage_branch_account')::boolean,manage_branch_account),
    manage_branch_settings=coalesce((p_permissions->>'manage_branch_settings')::boolean,manage_branch_settings),
    manage_whatsapp=coalesce((p_permissions->>'manage_whatsapp')::boolean,manage_whatsapp),
    delete_branch=coalesce((p_permissions->>'delete_branch')::boolean,delete_branch),
    updated_by=p_actor_id,updated_at=now()
  where admin_user_id=p_admin_user_id;
  insert into private.platform_activity_logs(actor_user_id,actor_role,action,details)
  select p_actor_id,'super_admin','update_admin_access',jsonb_build_object('username',username,'branch_count',cardinality(coalesce(p_branch_ids,'{}'::uuid[])))
  from private.platform_accounts where user_id=p_admin_user_id;
end;
$$;

revoke all on function public.platform_account_by_user(uuid) from public,anon,authenticated;
revoke all on function public.platform_context_for_user(uuid) from public,anon,authenticated;
revoke all on function public.platform_admin_details(uuid) from public,anon,authenticated;
revoke all on function public.platform_create_admin_record(uuid,text,text,uuid,uuid[]) from public,anon,authenticated;
revoke all on function public.platform_update_admin_access(uuid,uuid,uuid[],jsonb) from public,anon,authenticated;
grant execute on function public.platform_account_by_user(uuid) to service_role;
grant execute on function public.platform_context_for_user(uuid) to service_role;
grant execute on function public.platform_admin_details(uuid) to service_role;
grant execute on function public.platform_create_admin_record(uuid,text,text,uuid,uuid[]) to service_role;
grant execute on function public.platform_update_admin_access(uuid,uuid,uuid[],jsonb) to service_role;


create or replace function public.platform_update_branch_profile(p_actor_id uuid,p_branch_id uuid,p_nama text,p_pengelola_nama text,p_pengelola_nip text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare a private.platform_accounts%rowtype; p private.admin_permissions%rowtype; b public.cabang%rowtype;
begin
  select * into a from private.platform_accounts where user_id=p_actor_id and is_active=true;
  if not found then raise exception 'Akses platform tidak aktif'; end if;
  if a.role='admin' then
    select * into p from private.admin_permissions where admin_user_id=p_actor_id;
    if not found or not p.manage_branch_profile then raise exception 'Izin mengelola profil cabang tidak tersedia'; end if;
    if not exists(select 1 from private.admin_cabang_access where admin_user_id=p_actor_id and cabang_id=p_branch_id) then raise exception 'Cabang di luar penugasan Admin'; end if;
  end if;
  if length(trim(p_nama))<3 or length(trim(p_nama))>80 then raise exception 'Nama cabang harus 3–80 karakter'; end if;
  if exists(select 1 from public.cabang where lower(nama)=lower(trim(p_nama)) and id<>p_branch_id) then raise exception 'Nama cabang sudah digunakan'; end if;
  update public.cabang set nama=trim(p_nama),pengelola_nama=nullif(trim(coalesce(p_pengelola_nama,'')),''),pengelola_nip=nullif(trim(coalesce(p_pengelola_nip,'')),'')
  where id=p_branch_id returning * into b;
  if not found then raise exception 'Cabang tidak ditemukan'; end if;
  insert into private.platform_activity_logs(actor_user_id,actor_role,action,target_branch_id,target_branch_name)
  values(p_actor_id,a.role,'update_branch_profile',b.id,b.nama);
  return jsonb_build_object('id',b.id,'kode',b.kode,'nama',b.nama,'aktif',b.aktif,'pengelola_nama',b.pengelola_nama,'pengelola_nip',b.pengelola_nip);
end;
$$;

create or replace function public.platform_delete_branch(p_actor_id uuid,p_branch_id uuid,p_confirm_name text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare a private.platform_accounts%rowtype; p private.admin_permissions%rowtype; b public.cabang%rowtype; auth_id uuid;
begin
  select * into a from private.platform_accounts where user_id=p_actor_id and is_active=true;
  if not found then raise exception 'Akses platform tidak aktif'; end if;
  if a.role='admin' then
    select * into p from private.admin_permissions where admin_user_id=p_actor_id;
    if not found or not p.delete_branch then raise exception 'Izin menghapus cabang tidak tersedia'; end if;
    if not exists(select 1 from private.admin_cabang_access where admin_user_id=p_actor_id and cabang_id=p_branch_id) then raise exception 'Cabang di luar penugasan Admin'; end if;
  end if;
  select * into b from public.cabang where id=p_branch_id for update;
  if not found then raise exception 'Cabang tidak ditemukan'; end if;
  if trim(coalesce(p_confirm_name,''))<>b.nama then raise exception 'Nama cabang untuk konfirmasi tidak cocok'; end if;
  auth_id:=b.auth_user_id;
  insert into private.platform_activity_logs(actor_user_id,actor_role,action,target_branch_id,target_branch_name,details)
  values(p_actor_id,a.role,'delete_branch',b.id,b.nama,jsonb_build_object('auth_user_id',auth_id,'auth_cleanup',case when auth_id is null then 'not_required' else 'pending' end));
  delete from public.cabang where id=b.id;
  return jsonb_build_object('branch_name',b.nama,'auth_user_id',auth_id);
end;
$$;

revoke all on function public.platform_update_branch_profile(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.platform_delete_branch(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.platform_update_branch_profile(uuid,uuid,text,text,text) to service_role;
grant execute on function public.platform_delete_branch(uuid,uuid,text) to service_role;


create or replace function public.platform_mark_auth_cleanup(p_auth_user_id uuid,p_success boolean,p_error text default null)
returns void language sql security definer set search_path=''
as $$
  update private.platform_activity_logs
  set details=details||jsonb_build_object('auth_cleanup',case when p_success then 'complete' else 'pending' end,'auth_cleanup_error',case when p_success then null else left(coalesce(p_error,'cleanup failed'),300) end)
  where id=(select id from private.platform_activity_logs where action='delete_branch' and details->>'auth_user_id'=p_auth_user_id::text order by created_at desc,id desc limit 1);
$$;
revoke all on function public.platform_mark_auth_cleanup(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.platform_mark_auth_cleanup(uuid,boolean,text) to service_role;
