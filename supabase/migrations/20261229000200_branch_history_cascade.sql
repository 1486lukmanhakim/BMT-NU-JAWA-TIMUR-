-- Ensure permanent branch deletion removes every operational descendant,
-- including legacy reminder snapshots and webhook queue rows.
-- This migration is committed to the preview branch only; it has NOT been
-- applied to the production Supabase database.

begin;

-- Existing branch-linked tables whose FKs previously blocked deletion or
-- allowed detached historical records to remain.
alter table public.anggota
  drop constraint if exists anggota_cabang_id_fkey;
alter table public.anggota
  add constraint anggota_cabang_id_fkey
  foreign key (cabang_id) references public.cabang(id) on delete cascade;

alter table public.app_users
  drop constraint if exists app_users_cabang_id_fkey;
alter table public.app_users
  add constraint app_users_cabang_id_fkey
  foreign key (cabang_id) references public.cabang(id) on delete cascade;

alter table public.dokumen_terbit
  drop constraint if exists dokumen_terbit_cabang_id_fkey;
alter table public.dokumen_terbit
  add constraint dokumen_terbit_cabang_id_fkey
  foreign key (cabang_id) references public.cabang(id) on delete cascade;

-- Janji Bayar had cabang_id but no FK. Without this relationship, a branch
-- delete could leave the promise snapshot behind after its member is deleted.
alter table public.pengingat_excel_janji_bayar
  drop constraint if exists pengingat_excel_janji_bayar_cabang_id_fkey;
alter table public.pengingat_excel_janji_bayar
  add constraint pengingat_excel_janji_bayar_cabang_id_fkey
  foreign key (cabang_id) references public.cabang(id) on delete cascade;

-- Fonnte webhook queue rows are branch-specific and must not survive a branch.
alter table private.fonnte_status_event_queue
  drop constraint if exists fonnte_status_event_queue_cabang_id_fkey;
alter table private.fonnte_status_event_queue
  add constraint fonnte_status_event_queue_cabang_id_fkey
  foreign key (cabang_id) references public.cabang(id) on delete cascade;

-- Financing rows are children of member rows. Cascade these links as well,
-- otherwise RESTRICT can prevent deleting a member during branch cleanup.
alter table public.pembiayaan_personal
  drop constraint if exists pembiayaan_personal_anggota_personal_id_fkey;
alter table public.pembiayaan_personal
  add constraint pembiayaan_personal_anggota_personal_id_fkey
  foreign key (anggota_personal_id) references public.anggota_personal(id) on delete cascade;

alter table public.pembiayaan_lasisma
  drop constraint if exists pembiayaan_lasisma_anggota_lasisma_id_fkey;
alter table public.pembiayaan_lasisma
  add constraint pembiayaan_lasisma_anggota_lasisma_id_fkey
  foreign key (anggota_lasisma_id) references public.anggota_lasisma(id) on delete cascade;

alter table public.pembiayaan_mgb
  drop constraint if exists pembiayaan_mgb_anggota_mgb_id_fkey;
alter table public.pembiayaan_mgb
  add constraint pembiayaan_mgb_anggota_mgb_id_fkey
  foreign key (anggota_mgb_id) references public.anggota_mgb(id) on delete cascade;

comment on constraint anggota_cabang_id_fkey on public.anggota is
  'Permanent branch deletion removes branch member records.';
comment on constraint pengingat_excel_janji_bayar_cabang_id_fkey on public.pengingat_excel_janji_bayar is
  'Janji Bayar snapshots belong to one branch and are deleted with it.';
comment on constraint fonnte_status_event_queue_cabang_id_fkey on private.fonnte_status_event_queue is
  'Webhook status queue rows belong to one branch and are deleted with it.';

commit;
