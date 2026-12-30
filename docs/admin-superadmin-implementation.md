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
- Before the preview cascade migration, the following direct branch foreign keys did not cascade: `anggota.cabang_id`, `app_users.cabang_id` (RESTRICT), and `dokumen_terbit.cabang_id`. The preview migration changes these to `ON DELETE CASCADE`.
- `pengingat_excel_janji_bayar` links to member rows with `ON DELETE SET NULL` and previously had no FK from its own `cabang_id`; the preview migration adds a branch FK with `ON DELETE CASCADE`. `pengingat_excel_pembayaran` links to member rows with `ON DELETE SET NULL`, but already has a branch FK with `ON DELETE CASCADE`, so it is removed with the branch.
- `pengingat_excel_riwayat` has a direct `cabang_id` FK (cascade), and its Fonnte request child rows cascade from the history row.
- `private.fonnte_status_event_queue` has a `cabang_id` column but previously had no FK; the preview migration adds an `ON DELETE CASCADE` relationship.
- Financing rows in `pembiayaan_personal`, `pembiayaan_lasisma`, and `pembiayaan_mgb` previously used `ON DELETE RESTRICT` to their member rows. The preview migration changes those three member relationships to `ON DELETE CASCADE` so branch-level cascades cannot be blocked by financing descendants.\n- A read-only orphan check found zero existing orphan rows in `pengingat_excel_janji_bayar`, `private.fonnte_status_event_queue`, `anggota`, `app_users`, and `dokumen_terbit` at inspection time.\n- `public.cabang.auth_user_id` references Auth users with `ON DELETE SET NULL`. The account deletion must be coordinated by the trusted Edge Function, not assumed to happen from deleting the branch row.
- Two existing private scheduler tables currently have RLS disabled: `private.pengingat_excel_jadwal` and `private.pengingat_excel_fonnte_schedule_state`. This was surfaced as an existing security warning. Do not enable RLS without first defining the intended server-side policies/privileges.

## Permanent branch deletion
Do not expose direct client-side DELETE against `public.cabang`.
The final deletion endpoint must:
1. Validate the caller's Supabase session and platform role.
2. For Admin, validate both `delete_branch` and the explicit branch assignment.
3. For Super Admin, allow any existing branch.
4. Delete the branch through the database cascade after the cascade migration is installed; Janji Bayar and payment snapshots are tied to the branch directly, while member references may use `ON DELETE SET NULL` without leaving branch records behind.
5. Use a server-side transactional database function to remove the branch and all relational descendants.
6. Coordinate deletion of the branch Auth user through the trusted Edge Function. PostgreSQL and Supabase Auth do not share a transaction, so implement a retryable cleanup/saga and never report full success if Auth cleanup is incomplete.
7. Keep a minimal audit event in `private.platform_activity_logs` with a branch-name snapshot and no operational/member/WhatsApp payload.

## Migration safety
The initial migration is additive. It creates private role, assignment, permission, and audit tables with RLS enabled and no browser policies. It does not alter current production data, existing branch login, existing branch policies, or deletion constraints.

## Preview branch cascade migration
- Added `supabase/migrations/20261229000200_branch_history_cascade.sql`.
- It changes branch/member descendants to cascade, adds missing branch FKs for Janji Bayar and the private Fonnte status queue, and changes financing-to-member FKs from RESTRICT to CASCADE.
- The following existing relationships already cascade and remain unchanged: member-group tables, payment snapshots, reminder history, Fonnte request children, branch settings/configuration, and reminder schedule state.
- This is only committed to the preview Git branch. It has not been applied to the production database.
- Platform audit logs intentionally remain outside branch cascade relationships, preserving the minimal deletion audit.


## Platform preview implementation
- The existing login.html keeps its current username/PIN controls. Successful platform login redirects by the server-returned account role; branch accounts continue to the existing dashboard.
- admin.html and super-admin.html are separate role-guarded views. platform.js calls the Edge Function with the authenticated session; it does not accept browser-supplied role or branch scope.
- Super Admin can create Admin identities, assign multiple branches, and update the six granular permission flags. Admin branch context is limited to the assigned branch IDs.
- Branch profile changes and permanent deletion are exposed only through server-side RPCs. Deletion requires typing the exact branch name. The database function checks the caller's platform role, assignment, and delete_branch permission before deleting. The cascade migration must be installed first; if a restrictive foreign key remains, PostgreSQL rejects the delete and the branch transaction rolls back.
- The branch Auth user is deleted after the relational transaction. If Auth cleanup fails, the API returns a partial-cleanup warning and preserves an audit record with cleanup state; it does not claim full success.
- Private tables are not queried directly by browser clients or the Edge Function through PostgREST. Restricted service_role-only public RPCs perform the private-schema reads/writes.
- No platform account has been provisioned yet. A first Super Admin bootstrap procedure is still required before the platform login can be used.
- The new migration and Edge Function changes are committed to this preview branch only. Neither the migration nor the Edge Function has been deployed to the production Supabase project.


## Integrasi produksi 30 Desember 2026
- Perubahan halaman login digabungkan ke versi `main` terbaru: dropdown pencarian cabang dan tombol pilih tetap dipertahankan, lalu login platform diarahkan ke halaman Admin/Super Admin berdasarkan role dari server.
- Migration bootstrap Super Admin diberi versi `20261229000250` agar tidak berbenturan dengan migration branch-history yang juga memakai versi `20261229000200` pada preview.
- Seluruh migration tetap perlu ditinjau dan diterapkan secara terkontrol ke Supabase produksi; commit ke Git saja tidak menjalankan SQL.
