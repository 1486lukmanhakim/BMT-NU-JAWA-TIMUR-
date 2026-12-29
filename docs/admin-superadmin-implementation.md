# Admin & Super Admin — implementation notes

## Login
- Keep the existing public login screen and its username/PIN fields unchanged.
- Existing branch accounts continue through the current branch login path.
- Platform accounts are resolved server-side by the same login endpoint and redirected after authentication based on trusted account metadata.
- Never accept a role, user ID, branch scope, or permission from browser-supplied values.

## Roles and scope
- `private.platform_accounts` stores only platform-level `admin` and `super_admin` identities.
- Existing `public.app_users.role` remains a branch-operational role and must not be repurposed.
- `private.admin_cabang_access` allows one Admin to be assigned multiple branches.
- Admin queries and mutations must validate the assignment on the server for every target branch.
- Super Admin has global scope and is never limited by the assignment table.
- `private.admin_permissions` stores granular Admin capabilities. Branch assignment is still required even when a capability is enabled.

## Database inspection findings (production, read-only)
- The current login is a custom username/PIN flow handled by `supabase/functions/branch-access/index.ts`; it is not a conventional email/password login form. The existing login UI can remain unchanged, but the Edge Function must safely distinguish platform accounts from branch accounts.
- `public.app_users.role` currently contains branch-level roles and must remain separate from platform roles.
- Several branch-linked tables already cascade on branch deletion, including the four reminder-member group tables, financing tables, reminder history tables, branch notification configuration, and Fonnte schedule/config tables.
- The following direct branch foreign keys do not cascade: `anggota.cabang_id`, `app_users.cabang_id` (currently RESTRICT), and `dokumen_terbit.cabang_id`.
- `pengingat_excel_janji_bayar` and `pengingat_excel_pembayaran` link to member rows with `ON DELETE SET NULL`; a permanent branch deletion must explicitly remove these records before member deletion or they will remain as orphaned branch data.
- `pengingat_excel_riwayat` has a direct `cabang_id` FK (cascade), and its Fonnte request child rows cascade from the history row.
- `private.fonnte_status_event_queue` has a `cabang_id` column; its FK behavior must be included in the deletion review.
- `public.cabang.auth_user_id` references Auth users with `ON DELETE SET NULL`. The account deletion must be coordinated by the trusted Edge Function, not assumed to happen from deleting the branch row.
- Two existing private scheduler tables currently have RLS disabled: `private.pengingat_excel_jadwal` and `private.pengingat_excel_fonnte_schedule_state`. This was surfaced as an existing security warning. Do not enable RLS without first defining the intended server-side policies/privileges.

## Permanent branch deletion
Do not expose direct client-side DELETE against `public.cabang`.
The final deletion endpoint must:
1. Validate the caller's Supabase session and platform role.
2. For Admin, validate both `delete_branch` and the explicit branch assignment.
3. For Super Admin, allow any existing branch.
4. Explicitly remove branch-linked Janji Bayar and payment snapshots that use `ON DELETE SET NULL`.
5. Use a server-side transactional database function to remove the branch and all relational descendants.
6. Coordinate deletion of the branch Auth user through the trusted Edge Function. PostgreSQL and Supabase Auth do not share a transaction, so implement a retryable cleanup/saga and never report full success if Auth cleanup is incomplete.
7. Keep a minimal audit event in `private.platform_activity_logs` with a branch-name snapshot and no operational/member/WhatsApp payload.

## Migration safety
The initial migration is additive. It creates private role, assignment, permission, and audit tables with RLS enabled and no browser policies. It does not alter current production data, existing branch login, existing branch policies, or deletion constraints.
