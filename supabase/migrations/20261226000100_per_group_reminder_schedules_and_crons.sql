CREATE TABLE IF NOT EXISTS private.pengingat_excel_jadwal (
  cabang_id uuid NOT NULL REFERENCES public.cabang(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  produk text NOT NULL CHECK (produk IN ('personal','mgb','lasisma','janji_bayar')),
  jenis text NOT NULL CHECK (
    (produk = 'janji_bayar' AND jenis = 'janji_bayar')
    OR (produk <> 'janji_bayar' AND jenis IN ('jatuh_tempo','tunggakan'))
  ),
  enabled boolean NOT NULL DEFAULT true,
  hari_sebelum integer NOT NULL DEFAULT 1 CHECK (hari_sebelum BETWEEN 0 AND 30),
  jam_kirim time NOT NULL DEFAULT time '09:00',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cabang_id, produk, jenis)
);
CREATE INDEX IF NOT EXISTS pengingat_excel_jadwal_owner_idx
  ON private.pengingat_excel_jadwal(owner_id, cabang_id);

CREATE OR REPLACE FUNCTION private.sinkronkan_cron_excel_jadwal(
  p_cabang_id uuid,p_produk text,p_jenis text,p_enabled boolean,p_jam_kirim time
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_job_name text := 'excel-' || replace(p_cabang_id::text,'-','') || '-' || p_produk || '-' || p_jenis;
  v_total_minutes integer; v_cron text; v_command text; v_job_id bigint;
BEGIN
  IF NOT coalesce(p_enabled,false) THEN
    PERFORM cron.unschedule(v_job_name);
    RETURN NULL;
  END IF;
  v_total_minutes := mod(extract(hour FROM p_jam_kirim)::integer*60
    + extract(minute FROM p_jam_kirim)::integer - 420 + 1440,1440);
  v_cron := format('%s %s * * *',mod(v_total_minutes,60),floor(v_total_minutes::numeric/60)::integer);
  v_command := format('select private.proses_pengingat_excel_jadwal(%L::uuid,%L,%L);',p_cabang_id,p_produk,p_jenis);
  v_job_id := cron.schedule(v_job_name,v_cron,v_command);
  RETURN v_job_id;
END;
$function$;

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

CREATE OR REPLACE FUNCTION public.get_jadwal_pengingat_excel(p_cabang_id uuid,p_produk text,p_jenis text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE r private.pengingat_excel_jadwal%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.cabang c WHERE c.id=p_cabang_id
      AND (c.owner_id=auth.uid() OR c.auth_user_id=auth.uid()
        OR c.id=nullif(auth.jwt()->'app_metadata'->>'cabang_id','')::uuid)
  ) THEN RAISE EXCEPTION 'Cabang tidak ditemukan atau akses tidak diizinkan.'; END IF;
  SELECT * INTO r FROM private.pengingat_excel_jadwal
  WHERE cabang_id=p_cabang_id AND produk=p_produk AND jenis=p_jenis;
  RETURN jsonb_build_object('enabled',coalesce(r.enabled,true),
    'hari_sebelum',coalesce(r.hari_sebelum,1),
    'jam_kirim',to_char(coalesce(r.jam_kirim,time '09:00'),'HH24:MI'));
END;
$function$;

CREATE OR REPLACE FUNCTION public.simpan_jadwal_pengingat_excel(
  p_cabang_id uuid,p_produk text,p_jenis text,p_hari_sebelum integer,p_jam_kirim time,p_enabled boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_owner uuid; v_job_id bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.cabang c WHERE c.id=p_cabang_id
      AND (c.owner_id=auth.uid() OR c.auth_user_id=auth.uid()
        OR c.id=nullif(auth.jwt()->'app_metadata'->>'cabang_id','')::uuid)
  ) THEN RAISE EXCEPTION 'Cabang tidak ditemukan atau akses tidak diizinkan.'; END IF;
  IF p_hari_sebelum IS NULL OR p_hari_sebelum NOT BETWEEN 0 AND 30 OR p_jam_kirim IS NULL
    THEN RAISE EXCEPTION 'Hari pengingat harus H-0 sampai H-30 dan jam harus valid.'; END IF;
  IF NOT ((p_produk='janji_bayar' AND p_jenis='janji_bayar')
    OR (p_produk IN ('personal','mgb','lasisma') AND p_jenis IN ('jatuh_tempo','tunggakan')))
    THEN RAISE EXCEPTION 'Kelompok atau jenis pengingat tidak valid.'; END IF;
  SELECT coalesce(c.owner_id,c.auth_user_id) INTO v_owner FROM public.cabang c WHERE c.id=p_cabang_id;
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Pemilik cabang tidak ditemukan.'; END IF;
  INSERT INTO private.pengingat_excel_jadwal
    (cabang_id,owner_id,produk,jenis,enabled,hari_sebelum,jam_kirim,updated_at)
  VALUES (p_cabang_id,v_owner,p_produk,p_jenis,coalesce(p_enabled,true),p_hari_sebelum,p_jam_kirim,now())
  ON CONFLICT (cabang_id,produk,jenis) DO UPDATE
    SET owner_id=excluded.owner_id,enabled=excluded.enabled,hari_sebelum=excluded.hari_sebelum,
        jam_kirim=excluded.jam_kirim,updated_at=now();
  v_job_id := private.sinkronkan_cron_excel_jadwal(p_cabang_id,p_produk,p_jenis,coalesce(p_enabled,true),p_jam_kirim);
  RETURN jsonb_build_object('status','success','enabled',coalesce(p_enabled,true),
    'produk',p_produk,'jenis',p_jenis,'hari_sebelum',p_hari_sebelum,
    'jam_kirim',to_char(p_jam_kirim,'HH24:MI'),'job_id',v_job_id,'berlaku_mulai','segera');
END;
$function$;

REVOKE ALL ON FUNCTION private.sinkronkan_cron_excel_jadwal(uuid,text,text,boolean,time) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.proses_pengingat_excel_jadwal(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_jadwal_pengingat_excel(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.simpan_jadwal_pengingat_excel(uuid,text,text,integer,time,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_jadwal_pengingat_excel(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.simpan_jadwal_pengingat_excel(uuid,text,text,integer,time,boolean) TO authenticated;

INSERT INTO private.pengingat_excel_jadwal
  (cabang_id,owner_id,produk,jenis,enabled,hari_sebelum,jam_kirim)
SELECT c.id,coalesce(c.owner_id,c.auth_user_id),v.produk,v.jenis,coalesce(s.enabled,true),
       CASE WHEN v.produk='janji_bayar' THEN 1 ELSE coalesce(s.days_before,7) END,
       coalesce(s.send_time,time '09:00')
FROM public.cabang c
LEFT JOIN private.pengingat_tagihan_settings s ON s.cabang_id=c.id
CROSS JOIN (VALUES
  ('personal','jatuh_tempo'),('personal','tunggakan'),
  ('mgb','jatuh_tempo'),('mgb','tunggakan'),
  ('lasisma','jatuh_tempo'),('lasisma','tunggakan'),
  ('janji_bayar','janji_bayar')
) AS v(produk,jenis)
WHERE coalesce(c.owner_id,c.auth_user_id) IS NOT NULL
ON CONFLICT (cabang_id,produk,jenis) DO NOTHING;

DO $block$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job
    WHERE jobname LIKE 'pengingat-h7-%' OR jobname LIKE 'pengingat-excel-janji-h1-%'
  LOOP PERFORM cron.unschedule(r.jobid); END LOOP;
  FOR r IN SELECT cabang_id,produk,jenis,enabled,jam_kirim FROM private.pengingat_excel_jadwal
  LOOP PERFORM private.sinkronkan_cron_excel_jadwal(r.cabang_id,r.produk,r.jenis,r.enabled,r.jam_kirim); END LOOP;
END;
$block$;
