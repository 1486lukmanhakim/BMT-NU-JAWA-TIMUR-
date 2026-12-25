-- Preserve the existing Fonnte send function while adding a database-side payment guard.
-- This also covers scheduled Janji Bayar H-1 sends, not only manual UI actions.
do $migration$
declare
  v_definition text;
  v_before text := 'v_date:=nullif(p_data->>''tanggal_jatuh_tempo'','''')::date;';
  v_after text := v_before || E'\n if exists (\n  select 1 from public.pengingat_excel_pembayaran p\n  where p.cabang_id=p_cabang_id\n    and p.produk=case when p_produk=''lainnya'' then ''personal'' else p_produk end\n    and p.kategori=p_kategori\n    and p.no_rekening=btrim(coalesce(p_data->>''no_rekening'',''''))\n    and p.tanggal_jatuh_tempo=v_date\n    and p.status=''sudah_bayar''\n ) then\n  raise exception ''Anggota sudah tercatat membayar untuk periode ini. Pengingat dibatalkan.'';\n end if;';
begin
  select pg_get_functiondef('private.kirim_pengingat_excel_data(uuid,uuid,jsonb,text,text,text,date,uuid,uuid)'::regprocedure)
    into v_definition;
  if position(v_before in v_definition)=0 then
    raise exception 'Titik penyisipan pengaman pembayaran tidak ditemukan; fungsi tidak diubah.';
  end if;
  v_definition := replace(v_definition,v_before,v_after);
  execute v_definition;
end
$migration$;
