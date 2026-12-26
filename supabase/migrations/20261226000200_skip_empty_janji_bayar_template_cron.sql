CREATE OR REPLACE FUNCTION private.proses_pengingat_excel_jadwal(
  p_cabang_id uuid,p_produk text,p_jenis text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_hari integer; v_target_day integer; v_owner uuid; v_template text;
  v_count integer := 0; v_id uuid; r record;
BEGIN
  SELECT j.hari_sebelum,j.owner_id INTO v_hari,v_owner
  FROM private.pengingat_excel_jadwal j
  WHERE j.cabang_id=p_cabang_id AND j.produk=p_produk AND j.jenis=p_jenis AND j.enabled=true;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF p_produk='janji_bayar' THEN
    SELECT coalesce(k.konfigurasi->>'template','') INTO v_template
    FROM public.pengingat_excel_konfigurasi k
    WHERE k.cabang_id=p_cabang_id AND k.owner_id=v_owner
      AND k.produk='janji_bayar' AND k.jenis='janji_bayar';
    IF coalesce(trim(v_template),'')='' THEN RETURN 0; END IF;
    FOR r IN
      SELECT p.* FROM public.pengingat_excel_janji_bayar p
      WHERE p.cabang_id=p_cabang_id AND p.status='aktif'
        AND p.tanggal_janji=v_today+v_hari AND p.pengingat_dikirim_pada IS NULL
      ORDER BY p.created_at,p.id FOR UPDATE SKIP LOCKED
    LOOP
      BEGIN
        v_id := private.kirim_pengingat_excel_data(
          r.cabang_id,r.owner_id,r.data_snapshot,r.produk,r.kategori,
          'janji_bayar',r.tanggal_janji,r.id,r.source_row_id
        );
        UPDATE public.pengingat_excel_janji_bayar
          SET pengingat_dikirim_pada=now(),updated_at=now() WHERE id=r.id;
        v_count := v_count+1;
      EXCEPTION WHEN OTHERS THEN
        INSERT INTO public.pengingat_excel_riwayat
          (cabang_id,owner_id,source_row_id,promise_id,produk,kategori,jenis,nama,nomor_hp,tanggal_janji,status,detail,failed_reason,failed_at,status_updated_at)
        VALUES
          (r.cabang_id,r.owner_id,r.source_row_id,r.id,r.produk,r.kategori,'janji_bayar',
           r.nama,r.nomor_hp,r.tanggal_janji,'gagal',left(sqlerrm,500),left(sqlerrm,500),now(),now());
      END;
    END LOOP;
    RETURN v_count;
  END IF;
  IF p_produk NOT IN ('personal','mgb','lasisma') OR p_jenis NOT IN ('jatuh_tempo','tunggakan') THEN
    RAISE EXCEPTION 'Jenis pengingat tidak valid.';
  END IF;
  SELECT coalesce(k.konfigurasi->>'template','') INTO v_template
  FROM public.pengingat_excel_konfigurasi k
  WHERE k.cabang_id=p_cabang_id AND k.owner_id=v_owner
    AND k.produk=p_produk AND k.jenis=p_jenis;
  IF coalesce(trim(v_template),'')='' AND p_produk='personal' THEN
    SELECT coalesce(k.konfigurasi->>'template','') INTO v_template
    FROM public.pengingat_excel_konfigurasi k
    WHERE k.cabang_id=p_cabang_id AND k.owner_id=v_owner
      AND k.produk='lainnya' AND k.jenis=p_jenis;
  END IF;
  IF coalesce(trim(v_template),'')='' THEN RETURN 0; END IF;
  v_target_day := extract(day FROM (v_today+v_hari))::integer;
  FOR r IN
    SELECT e.id,e.cabang_id,e.owner_id,e.data,e.kategori
    FROM public.pengingat_excel_lainnya e
    WHERE e.cabang_id=p_cabang_id AND e.kategori=p_jenis
      AND CASE WHEN p_produk='personal'
        THEN coalesce(nullif(e.data->>'_produk',''),'personal') IN ('personal','lainnya')
        ELSE coalesce(nullif(e.data->>'_produk',''),'personal')=p_produk END
      AND coalesce(e.data->>'tanggal_jatuh_tempo','') ~ '^\d{4}-\d{2}-\d{2}$'
      AND extract(day FROM (e.data->>'tanggal_jatuh_tempo')::date)::integer=v_target_day
      AND nullif(btrim(coalesce(e.data->>'no_rekening','')),'') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.pengingat_excel_riwayat h
        WHERE h.cabang_id=e.cabang_id AND h.source_row_id=e.id
          AND h.kategori=e.kategori AND h.jenis='otomatis'
          AND (h.created_at AT TIME ZONE 'Asia/Jakarta')::date=v_today
      )
      AND coalesce((
        SELECT p.status FROM public.pengingat_excel_pembayaran p
        WHERE p.cabang_id=e.cabang_id
          AND p.produk=CASE WHEN p_produk='personal' THEN 'personal' ELSE p_produk END
          AND p.kategori=e.kategori AND p.no_rekening=btrim(e.data->>'no_rekening')
          AND p.tanggal_jatuh_tempo=(e.data->>'tanggal_jatuh_tempo')::date
        ORDER BY p.dibuat DESC,p.id DESC LIMIT 1
      ),'dibatalkan') <> 'sudah_bayar'
    ORDER BY (e.data->>'tanggal_jatuh_tempo')::date,e.data->>'nama',e.id
    FOR UPDATE OF e SKIP LOCKED
  LOOP
    BEGIN
      v_id := private.kirim_pengingat_excel_data(
        r.cabang_id,r.owner_id,r.data,p_produk,p_jenis,'otomatis',NULL,NULL,r.id
      );
      v_count := v_count+1;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO public.pengingat_excel_riwayat
        (cabang_id,owner_id,source_row_id,produk,kategori,jenis,nama,nomor_hp,tanggal_jatuh_tempo,status,detail,failed_reason,failed_at,status_updated_at)
      VALUES
        (r.cabang_id,r.owner_id,r.id,p_produk,p_jenis,'otomatis',
         coalesce(r.data->>'nama','Anggota'),nullif(r.data->>'nomor_hp',''),
         nullif(r.data->>'tanggal_jatuh_tempo','')::date,'gagal',
         left(sqlerrm,500),left(sqlerrm,500),now(),now());
    END;
  END LOOP;
  RETURN v_count;
END;
$function$;
