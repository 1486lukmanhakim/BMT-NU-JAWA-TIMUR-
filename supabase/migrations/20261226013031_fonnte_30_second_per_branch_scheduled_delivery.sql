CREATE TABLE IF NOT EXISTS private.pengingat_excel_fonnte_schedule_state (
  cabang_id uuid PRIMARY KEY REFERENCES public.cabang(id) ON DELETE CASCADE,
  last_scheduled_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.pengingat_excel_fonnte_request
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

REVOKE ALL ON TABLE private.pengingat_excel_fonnte_schedule_state FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.alokasikan_jadwal_fonnte(p_cabang_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_last timestamptz;
  v_next timestamptz;
BEGIN
  INSERT INTO private.pengingat_excel_fonnte_schedule_state(cabang_id)
  VALUES (p_cabang_id)
  ON CONFLICT (cabang_id) DO NOTHING;

  SELECT s.last_scheduled_at
    INTO v_last
    FROM private.pengingat_excel_fonnte_schedule_state s
   WHERE s.cabang_id=p_cabang_id
   FOR UPDATE;

  v_next := greatest(
    clock_timestamp() + interval '30 seconds',
    coalesce(v_last + interval '30 seconds', clock_timestamp() + interval '30 seconds')
  );

  UPDATE private.pengingat_excel_fonnte_schedule_state
     SET last_scheduled_at=v_next, updated_at=now()
   WHERE cabang_id=p_cabang_id;

  RETURN v_next;
END;
$function$;

REVOKE ALL ON FUNCTION private.alokasikan_jadwal_fonnte(uuid) FROM PUBLIC, anon, authenticated;

DO $block$
DECLARE
  v_def text;
  v_original text;
BEGIN
  SELECT pg_get_functiondef('private.kirim_pengingat_excel_data(uuid,uuid,jsonb,text,text,text,date,uuid,uuid)'::regprocedure)
    INTO v_def;
  v_original := v_def;

  IF position('v_today date; v_months_overdue integer;' in v_def)=0
     OR position('if coalesce(trim(v_message),'''')='''' then raise exception ''Hasil format pesan WhatsApp kosong. Pengiriman dibatalkan.''; end if;' in v_def)=0
     OR position('jsonb_build_object(''target'',v_phone,''message'',v_message,''countryCode'',''62'')' in v_def)=0
     OR position('insert into private.pengingat_excel_fonnte_request(riwayat_id,cabang_id,request_id)' in v_def)=0 THEN
    RAISE EXCEPTION 'Struktur fungsi pengiriman berubah; migrasi dihentikan agar tidak menimpa logika yang berbeda.';
  END IF;

  v_def := replace(
    v_def,
    'v_today date; v_months_overdue integer;',
    'v_today date; v_months_overdue integer; v_scheduled_at timestamptz;'
  );

  v_def := replace(
    v_def,
    'if coalesce(trim(v_message),'''')='''' then raise exception ''Hasil format pesan WhatsApp kosong. Pengiriman dibatalkan.''; end if;',
    'if coalesce(trim(v_message),'''')='''' then raise exception ''Hasil format pesan WhatsApp kosong. Pengiriman dibatalkan.''; end if;' || E'\n' ||
    ' v_scheduled_at := private.alokasikan_jadwal_fonnte(p_cabang_id);'
  );

  v_def := replace(
    v_def,
    'jsonb_build_object(''target'',v_phone,''message'',v_message,''countryCode'',''62'')',
    'jsonb_build_object(''target'',v_phone,''message'',v_message,''countryCode'',''62'',''schedule'',extract(epoch from v_scheduled_at)::bigint)'
  );

  v_def := replace(
    v_def,
    'insert into private.pengingat_excel_fonnte_request(riwayat_id,cabang_id,request_id)' || E'\n' ||
    '  values(v_id,p_cabang_id,v_request);',
    'insert into private.pengingat_excel_fonnte_request(riwayat_id,cabang_id,request_id,scheduled_at)' || E'\n' ||
    '  values(v_id,p_cabang_id,v_request,v_scheduled_at);'
  );

  IF v_def=v_original OR position('v_scheduled_at' in v_def)=0
     OR position('''schedule''' in v_def)=0
     OR position('scheduled_at' in v_def)=0 THEN
    RAISE EXCEPTION 'Gagal menyisipkan parameter schedule Fonnte secara lengkap.';
  END IF;

  EXECUTE v_def;
END;
$block$;

-- Rekonsiliasi respons HTTP asinkron; tidak memeriksa atau menjalankan ulang jadwal pengingat.
DO $block$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='excel-fonnte-response-reconcile') THEN
    PERFORM cron.unschedule('excel-fonnte-response-reconcile');
  END IF;
  PERFORM cron.schedule(
    'excel-fonnte-response-reconcile',
    '*/5 * * * *',
    'select private.proses_respons_pengingat_excel();'
  );
END;
$block$;
