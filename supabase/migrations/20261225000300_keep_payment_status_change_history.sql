-- Payment status is append-only: every mark-paid and cancellation is a separate history row.
-- The application derives the current status from the newest event for each account and due period.
alter table public.pengingat_excel_pembayaran
  drop constraint if exists pengingat_excel_pembayaran_periode_unique;

create index if not exists pengingat_excel_pembayaran_latest_idx
  on public.pengingat_excel_pembayaran
  (cabang_id, produk, kategori, no_rekening, tanggal_jatuh_tempo, dibuat desc, id desc);

do $migration$
declare
  v_definition text;
  v_before text := 'and p.status=''sudah_bayar''';
  v_after text := E'and (\n     select p_latest.status\n     from public.pengingat_excel_pembayaran p_latest\n     where p_latest.cabang_id=p_cabang_id\n       and p_latest.produk=case when p_produk=''lainnya'' then ''personal'' else p_produk end\n       and p_latest.kategori=p_kategori\n       and p_latest.no_rekening=btrim(coalesce(p_data->>''no_rekening'',''''))\n       and p_latest.tanggal_jatuh_tempo=v_date\n     order by p_latest.dibuat desc,p_latest.id desc\n     limit 1\n    )=''sudah_bayar''';
begin
  select pg_get_functiondef('private.kirim_pengingat_excel_data(uuid,uuid,jsonb,text,text,text,date,uuid,uuid)'::regprocedure)
    into v_definition;
  if position(v_before in v_definition)=0 then
    raise exception 'Kondisi pengaman pembayaran tidak ditemukan; fungsi tidak diubah.';
  end if;
  v_definition := replace(v_definition,v_before,v_after);
  execute v_definition;
end
$migration$;
