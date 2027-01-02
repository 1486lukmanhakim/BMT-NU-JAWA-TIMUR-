-- Pengaturan visibilitas baris nomor rekening pada Surat Permohonan Pembiayaan.
-- Default TRUE menjaga perilaku dokumen lama untuk seluruh cabang.
alter table public.cabang
  add column if not exists tampilkan_no_rekening boolean not null default true;

comment on column public.cabang.tampilkan_no_rekening is
  'Pengaturan per cabang untuk menampilkan baris No. Rekening pada Surat Permohonan Pembiayaan.';
