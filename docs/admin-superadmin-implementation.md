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

## Permanent branch deletion
Do not expose direct client-side DELETE against `public.cabang`.
The final deletion endpoint must:
1. Validate the caller's Supabase session and platform role.
2. For Admin, validate both `delete_branch` and the explicit branch assignment.
3. For Super Admin, allow any existing branch.
4. Use a server-side transactional database function to remove the branch and all relational descendants, including the Auth user. Auth user deletion must be coordinated by the trusted Edge Function because it is outside a PostgreSQL transaction.
5. Return success only after both database and Auth cleanup have completed; on partial failure, report a recoverable failure and do not claim the branch is fully deleted.
6. Keep a minimal audit event in `private.platform_activity_logs` with a branch-name snapshot and no operational/member/WhatsApp payload.

## Migration safety
The initial migration is additive. It creates private role, assignment, permission, and audit tables with RLS enabled and no browser policies. It does not alter current production data, existing branch login, existing branch policies, or deletion constraints.
