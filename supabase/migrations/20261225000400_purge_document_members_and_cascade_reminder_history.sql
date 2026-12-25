-- Hapus data pribadi anggota pembuatan dokumen setelah lebih dari 2 hari.
-- Data pengingat Excel dan seluruh data anggota pengingat tidak disentuh oleh cron ini.
create or replace function public.bersihkan_data_dokumen_pembiayaan_lama()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_draft integer := 0;
  v_dokumen integer := 0;
  v_anggota integer := 0;
begin
  delete from public.draft_pembiayaan
  where updated_at < now() - interval '2 days';
  get diagnostics v_draft = row_count;

  delete from public.dokumen_terbit
  where created_at < now() - interval '2 days';
  get diagnostics v_dokumen = row_count;

  delete from public.anggota
  where updated_at < now() - interval '2 days';
  get diagnostics v_anggota = row_count;

  return jsonb_build_object(
    'draft_dihapus', v_draft,
    'dokumen_terbit_dihapus', v_dokumen,
    'anggota_dihapus', v_anggota,
    'batas_umur', 'lebih dari 2 hari'
  );
end;
$function$;

-- Hapus semua laporan yang terikat ke baris anggota pengingat Excel saat anggota dihapus.
create or replace function public.hapus_riwayat_saat_anggota_pengingat_dihapus()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  delete from public.pengingat_excel_riwayat
  where source_row_id = old.id;

  delete from public.pengingat_excel_janji_bayar
  where source_row_id = old.id;

  delete from public.pengingat_excel_pembayaran
  where source_row_id = old.id;

  return old;
end;
$function$;

revoke all on function public.hapus_riwayat_saat_anggota_pengingat_dihapus() from public, anon, authenticated;

drop trigger if exists trg_hapus_riwayat_anggota_pengingat on public.pengingat_excel_lainnya;
create trigger trg_hapus_riwayat_anggota_pengingat
after delete on public.pengingat_excel_lainnya
for each row
execute function public.hapus_riwayat_saat_anggota_pengingat_dihapus();

-- Riwayat legacy ikut terhapus ketika anggota pengingat legacy dihapus.
alter table public.pengingat_anggota_riwayat
  drop constraint if exists pengingat_anggota_riwayat_anggota_id_fkey;

alter table public.pengingat_anggota_riwayat
  add constraint pengingat_anggota_riwayat_anggota_id_fkey
  foreign key (anggota_pengingat_id)
  references public.pengingat_anggota(id)
  on delete cascade;
