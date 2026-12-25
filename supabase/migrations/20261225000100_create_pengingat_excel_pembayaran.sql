create table if not exists public.pengingat_excel_pembayaran (
  id uuid primary key default gen_random_uuid(),
  cabang_id uuid not null references public.cabang(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  source_row_id uuid,
  produk text not null check (produk in ('personal','lasisma','mgb','lainnya')),
  kategori text not null check (kategori in ('jatuh_tempo','tunggakan')),
  no_rekening text not null,
  nama text not null,
  nomor_hp text,
  alamat text,
  tanggal_jatuh_tempo date not null,
  tanggal_bayar date,
  status text not null default 'sudah_bayar' check (status in ('sudah_bayar','dibatalkan')),
  dicatat_oleh uuid references auth.users(id) on delete set null,
  dicatat_oleh_nama text,
  dibuat timestamptz not null default now(),
  diperbarui timestamptz not null default now(),
  constraint pengingat_excel_pembayaran_periode_unique
    unique (cabang_id, produk, kategori, no_rekening, tanggal_jatuh_tempo)
);

create index if not exists pengingat_excel_pembayaran_cabang_status_idx
  on public.pengingat_excel_pembayaran (cabang_id, status, tanggal_bayar desc);
create index if not exists pengingat_excel_pembayaran_periode_idx
  on public.pengingat_excel_pembayaran (cabang_id, tanggal_jatuh_tempo);

alter table public.pengingat_excel_pembayaran enable row level security;

drop policy if exists pengingat_excel_pembayaran_branch_owner_access
  on public.pengingat_excel_pembayaran;
create policy pengingat_excel_pembayaran_branch_owner_access
  on public.pengingat_excel_pembayaran
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    and (
      ((select auth.jwt()) -> 'app_metadata' ->> 'cabang_id') is null
      or cabang_id::text = ((select auth.jwt()) -> 'app_metadata' ->> 'cabang_id')
    )
  )
  with check (
    owner_id = (select auth.uid())
    and (
      ((select auth.jwt()) -> 'app_metadata' ->> 'cabang_id') is null
      or cabang_id::text = ((select auth.jwt()) -> 'app_metadata' ->> 'cabang_id')
    )
  );

grant select, insert, update on public.pengingat_excel_pembayaran to authenticated;
