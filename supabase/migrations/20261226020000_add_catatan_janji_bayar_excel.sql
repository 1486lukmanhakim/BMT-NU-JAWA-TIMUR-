-- Simpan catatan pada Janji Bayar reguler (Personal/MGB/LASISMA).
-- Kolom catatan pada tabel janji bayar sudah tersedia; RPC diperluas agar UI
-- dapat menyimpan catatan tanpa mengubah alur pembatalan dan pengingat otomatis.

DROP FUNCTION IF EXISTS public.buat_janji_bayar_excel(uuid, uuid, date);

CREATE OR REPLACE FUNCTION public.buat_janji_bayar_excel(
  p_cabang_id uuid,
  p_source_row_id uuid,
  p_tanggal_janji date,
  p_catatan text DEFAULT ''
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_row record;
  v_produk text;
  v_id uuid;
  v_phone text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid.';
  END IF;
  IF p_tanggal_janji IS NULL OR p_tanggal_janji < (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Tanggal janji tidak boleh sebelum hari ini.';
  END IF;

  SELECT e.id,e.cabang_id,e.owner_id,e.kategori,e.data,
         e.anggota_personal_id,e.anggota_mgb_id,e.anggota_lasisma_id
    INTO v_row
  FROM public.pengingat_excel_lainnya e
  WHERE e.id=p_source_row_id
    AND e.cabang_id=p_cabang_id
    AND e.owner_id=auth.uid()
    AND (
      (auth.jwt()->'app_metadata'->>'cabang_id') IS NULL
      OR e.cabang_id::text=(auth.jwt()->'app_metadata'->>'cabang_id')
    );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data anggota tidak ditemukan pada cabang ini.';
  END IF;

  v_produk:=coalesce(v_row.data->>'_produk','lainnya');
  IF v_produk='personal' THEN v_produk:='lainnya'; END IF;
  IF v_produk NOT IN ('mgb','lainnya','lasisma') THEN
    RAISE EXCEPTION 'Produk anggota tidak dikenali: %',v_produk;
  END IF;

  v_phone:=regexp_replace(coalesce(v_row.data->>'nomor_hp',''),'[^0-9]','','g');
  IF left(v_phone,1)='0' THEN
    v_phone:='62'||substr(v_phone,2);
  ELSIF left(v_phone,2)<>'62' THEN
    v_phone:='62'||v_phone;
  END IF;
  IF v_phone !~ '^62[0-9]{8,13}$' THEN
    RAISE EXCEPTION 'Nomor WhatsApp anggota tidak valid.';
  END IF;

  UPDATE public.pengingat_excel_janji_bayar
     SET status='dibatalkan',updated_at=now()
   WHERE cabang_id=v_row.cabang_id
     AND owner_id=v_row.owner_id
     AND source_row_id=v_row.id
     AND status='aktif';

  INSERT INTO public.pengingat_excel_janji_bayar(
    cabang_id,owner_id,source_row_id,produk,kategori,nama,nomor_hp,
    data_snapshot,tanggal_janji,dibuat_oleh,anggota_personal_id,
    anggota_mgb_id,anggota_lasisma_id,catatan
  )
  VALUES(
    v_row.cabang_id,v_row.owner_id,v_row.id,v_produk,v_row.kategori,
    coalesce(v_row.data->>'nama','Anggota'),v_phone,v_row.data,
    p_tanggal_janji,auth.uid(),v_row.anggota_personal_id,
    v_row.anggota_mgb_id,v_row.anggota_lasisma_id,coalesce(p_catatan,'')
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

COMMENT ON FUNCTION public.buat_janji_bayar_excel(uuid,uuid,date,text)
IS 'Mencatat Janji Bayar anggota pembiayaan dan menyimpan catatan opsional; janji aktif sebelumnya tetap dibatalkan sesuai alur lama.';
