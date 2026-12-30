-- Private, rate-limited one-time bootstrap credential for the first Super Admin.
-- The bootstrap PIN hash is seeded separately through a trusted SQL call and never committed.

create table if not exists private.platform_bootstrap_guard (
  id boolean primary key default true check (id),
  username text not null,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz null,
  created_at timestamptz not null default now()
);
alter table private.platform_bootstrap_guard enable row level security;
revoke all on table private.platform_bootstrap_guard from public, anon, authenticated;
grant all on table private.platform_bootstrap_guard to service_role;

create or replace function public.platform_check_bootstrap_pin(p_username text,p_pin text)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
declare g private.platform_bootstrap_guard%rowtype;
begin
  select * into g from private.platform_bootstrap_guard where id=true for update;
  if not found then return false; end if;
  if g.locked_until is not null and g.locked_until>now() then return false; end if;
  if lower(trim(coalesce(p_username,'')))<>g.username
     or extensions.crypt(coalesce(p_pin,''),g.pin_hash)<>g.pin_hash then
    update private.platform_bootstrap_guard
      set failed_attempts=failed_attempts+1,
          locked_until=case when failed_attempts+1>=5 then now()+interval '30 minutes' else locked_until end
      where id=true;
    return false;
  end if;
  return true;
end;
$$;

drop function if exists public.platform_bootstrap_super_admin_record(uuid,text,text);
create or replace function public.platform_bootstrap_super_admin_record(
  p_user_id uuid,p_username text,p_display_name text,p_pin text
) returns void
language plpgsql
security definer
set search_path=''
as $$
declare g private.platform_bootstrap_guard%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('bmt-platform-first-super-admin-bootstrap'));
  select * into g from private.platform_bootstrap_guard where id=true for update;
  if not found or lower(trim(coalesce(p_username,'')))<>g.username
     or extensions.crypt(coalesce(p_pin,''),g.pin_hash)<>g.pin_hash
     or (g.locked_until is not null and g.locked_until>now()) then
    raise exception 'Aktivasi pertama tidak valid atau sudah ditutup';
  end if;
  if exists(select 1 from private.platform_accounts) then
    raise exception 'Akun platform sudah dibuat';
  end if;
  if lower(trim(coalesce(p_username,''))) !~ '^[a-z0-9._-]{3,64}$' then
    raise exception 'Username tidak valid';
  end if;
  if length(trim(coalesce(p_display_name,'')))<2 or length(trim(p_display_name))>80 then
    raise exception 'Nama Super Admin tidak valid';
  end if;
  if not exists(select 1 from auth.users where id=p_user_id) then
    raise exception 'Identitas login tidak ditemukan';
  end if;
  insert into private.platform_accounts(user_id,username,display_name,role,is_active,created_by)
  values(p_user_id,lower(trim(p_username)),trim(p_display_name),'super_admin',true,null);
  insert into private.platform_activity_logs(actor_user_id,actor_role,action,details)
  values(p_user_id,'super_admin','bootstrap_super_admin',jsonb_build_object('username',lower(trim(p_username))));
  delete from private.platform_bootstrap_guard where id=true;
end;
$$;

revoke all on function public.platform_check_bootstrap_pin(text,text) from public,anon,authenticated;
revoke all on function public.platform_bootstrap_super_admin_record(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.platform_check_bootstrap_pin(text,text) to service_role;
grant execute on function public.platform_bootstrap_super_admin_record(uuid,text,text,text) to service_role;
