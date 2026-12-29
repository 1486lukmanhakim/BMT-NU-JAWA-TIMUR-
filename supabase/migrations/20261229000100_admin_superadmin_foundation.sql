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
