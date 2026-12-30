-- Atomic one-time bootstrap for the first platform Super Admin.
-- The Edge Function must additionally require PLATFORM_BOOTSTRAP_SECRET (32+ chars).
-- This migration does not create users or alter existing branch accounts/data.

create or replace function public.platform_bootstrap_super_admin_record(
  p_user_id uuid,
  p_username text,
  p_display_name text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('bmt-platform-first-super-admin-bootstrap'));
  if exists(select 1 from private.platform_accounts) then
    raise exception 'Akun platform sudah dibuat';
  end if;
  if lower(trim(coalesce(p_username,''))) !~ '^[a-z0-9._-]{3,64}$' then
    raise exception 'Username tidak valid';
  end if;
  if length(trim(coalesce(p_display_name,''))) < 2 or length(trim(p_display_name)) > 80 then
    raise exception 'Nama Super Admin tidak valid';
  end if;
  if not exists(select 1 from auth.users where id=p_user_id) then
    raise exception 'Identitas login tidak ditemukan';
  end if;

  insert into private.platform_accounts(user_id,username,display_name,role,is_active,created_by)
  values(p_user_id,lower(trim(p_username)),trim(p_display_name),'super_admin',true,null);

  insert into private.platform_activity_logs(actor_user_id,actor_role,action,details)
  values(p_user_id,'super_admin','bootstrap_super_admin',jsonb_build_object('username',lower(trim(p_username))));
end;
$$;

revoke all on function public.platform_bootstrap_super_admin_record(uuid,text,text)
from public, anon, authenticated;
grant execute on function public.platform_bootstrap_super_admin_record(uuid,text,text)
to service_role;
