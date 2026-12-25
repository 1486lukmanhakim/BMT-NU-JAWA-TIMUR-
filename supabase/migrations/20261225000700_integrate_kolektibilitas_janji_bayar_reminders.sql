-- Satukan janji bayar Kolektibilitas dengan riwayat dan worker pengingat Janji Bayar H-1.
-- Pengingat reguler jatuh tempo/tunggakan tidak menggunakan data Kolektibilitas.

ALTER TABLE public.pengingat_excel_janji_bayar
  DROP CONSTRAINT IF EXISTS pengingat_excel_janji_bayar_produk_check,
  DROP CONSTRAINT IF EXISTS pengingat_excel_janji_bayar_kategori_check;
ALTER TABLE public.pengingat_excel_janji_bayar
  ADD CONSTRAINT pengingat_excel_janji_bayar_produk_check
    CHECK (produk = ANY (ARRAY['mgb','lainnya','kolektibilitas']::text[])),
  ADD CONSTRAINT pengingat_excel_janji_bayar_kategori_check
    CHECK (kategori = ANY (ARRAY['jatuh_tempo','tunggakan','kolektibilitas']::text[]));

ALTER TABLE public.pengingat_excel_riwayat
  DROP CONSTRAINT IF EXISTS pengingat_excel_riwayat_produk_check,
  DROP CONSTRAINT IF EXISTS pengingat_excel_riwayat_kategori_check;
ALTER TABLE public.pengingat_excel_riwayat
  ADD CONSTRAINT pengingat_excel_riwayat_produk_check
    CHECK (produk = ANY (ARRAY['mgb','lainnya','personal','lasisma','kolektibilitas']::text[])),
  ADD CONSTRAINT pengingat_excel_riwayat_kategori_check
    CHECK (kategori = ANY (ARRAY['jatuh_tempo','tunggakan','kolektibilitas']::text[]));

ALTER TABLE public.pengingat_excel_janji_bayar
  ADD COLUMN IF NOT EXISTS catatan text NOT NULL DEFAULT '';
ALTER TABLE public.pengingat_excel_janji_bayar ALTER COLUMN nomor_hp DROP NOT NULL;
ALTER TABLE public.pengingat_excel_riwayat ALTER COLUMN nomor_hp DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.buat_janji_bayar_kolektibilitas(
  p_cabang_id uuid,
  p_anggota_id uuid,
  p_tanggal_janji date,
  p_catatan text DEFAULT ''
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_member public.kolektibilitas_anggota%rowtype;
  v_phone text;
  v_digits text;
  v_id uuid;
  v_snapshot jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid.';
  END IF;
  IF p_tanggal_janji IS NULL OR p_tanggal_janji < (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Tanggal janji tidak boleh sebelum hari ini.';
  END IF;

  SELECT * INTO v_member
  FROM public.kolektibilitas_anggota a
  WHERE a.id = p_anggota_id
    AND a.cabang_id = p_cabang_id
    AND a.owner_id = auth.uid()
    AND a.aktif = true
    AND (
      (auth.jwt()->'app_metadata'->>'cabang_id') IS NULL
      OR a.cabang_id::text = (auth.jwt()->'app_metadata'->>'cabang_id')
    );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anggota Kolektibilitas tidak ditemukan pada cabang ini.';
  END IF;

  v_digits := regexp_replace(coalesce(v_member.data->>'nomor_hp',''), '[^0-9]', '', 'g');
  IF left(v_digits,2) = '00' THEN v_digits := substr(v_digits,3); END IF;
  IF left(v_digits,1) = '0' THEN
    v_phone := '62' || substr(v_digits,2);
  ELSIF left(v_digits,2) = '62' THEN
    v_phone := v_digits;
  ELSIF left(v_digits,1) = '8' THEN
    v_phone := '62' || v_digits;
  ELSE
    v_phone := NULL;
  END IF;
  IF v_phone !~ '^62[0-9]{8,13}$' THEN v_phone := NULL; END IF;

  UPDATE public.pengingat_excel_janji_bayar
  SET status = 'dibatalkan', updated_at = now()
  WHERE cabang_id = p_cabang_id
    AND owner_id = auth.uid()
    AND produk = 'kolektibilitas'
    AND data_snapshot->>'_kolektibilitas_anggota_id' = p_anggota_id::text
    AND status = 'aktif';

  v_snapshot := coalesce(v_member.data, '{}'::jsonb) ||
    jsonb_build_object(
      'nama', v_member.nama,
      'no_rekening', v_member.no_rekening,
      'nomor_hp', v_phone,
      'alamat', coalesce(v_member.data->>'alamat',''),
      '_kolektibilitas_anggota_id', v_member.id
    );

  INSERT INTO public.pengingat_excel_janji_bayar
    (cabang_id, owner_id, source_row_id, produk, kategori, nama, nomor_hp,
     data_snapshot, tanggal_janji, status, dibuat_oleh, catatan)
  VALUES
    (v_member.cabang_id, v_member.owner_id, NULL, 'kolektibilitas', 'kolektibilitas',
     v_member.nama, v_phone, v_snapshot, p_tanggal_janji, 'aktif', auth.uid(),
     coalesce(p_catatan,''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION private.sync_kolektibilitas_janji_bayar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_digits text;
  v_phone text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.pengingat_excel_riwayat h
    WHERE h.promise_id IN (
      SELECT p.id FROM public.pengingat_excel_janji_bayar p
      WHERE p.produk = 'kolektibilitas'
        AND p.data_snapshot->>'_kolektibilitas_anggota_id' = OLD.id::text
    );
    DELETE FROM public.pengingat_excel_janji_bayar p
    WHERE p.produk = 'kolektibilitas'
      AND p.data_snapshot->>'_kolektibilitas_anggota_id' = OLD.id::text;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.data->>'nomor_hp' IS DISTINCT FROM OLD.data->>'nomor_hp' THEN
    v_digits := regexp_replace(coalesce(NEW.data->>'nomor_hp',''), '[^0-9]', '', 'g');
    IF left(v_digits,2) = '00' THEN v_digits := substr(v_digits,3); END IF;
    IF left(v_digits,1) = '0' THEN v_phone := '62' || substr(v_digits,2);
    ELSIF left(v_digits,2) = '62' THEN v_phone := v_digits;
    ELSIF left(v_digits,1) = '8' THEN v_phone := '62' || v_digits;
    ELSE v_phone := NULL;
    END IF;
    IF v_phone !~ '^62[0-9]{8,13}$' THEN v_phone := NULL; END IF;

    UPDATE public.pengingat_excel_janji_bayar p
    SET nomor_hp = v_phone,
        data_snapshot = jsonb_set(p.data_snapshot, '{nomor_hp}', coalesce(to_jsonb(v_phone), 'null'::jsonb), true),
        updated_at = now()
    WHERE p.produk = 'kolektibilitas'
      AND p.status = 'aktif'
      AND p.data_snapshot->>'_kolektibilitas_anggota_id' = NEW.id::text;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_kolektibilitas_janji_bayar ON public.kolektibilitas_anggota;
CREATE TRIGGER trg_sync_kolektibilitas_janji_bayar
AFTER UPDATE OF data OR DELETE ON public.kolektibilitas_anggota
FOR EACH ROW EXECUTE FUNCTION private.sync_kolektibilitas_janji_bayar();

-- Migrasikan janji bayar lama; hanya janji terbaru per anggota yang tetap aktif.
WITH legacy AS (
  SELECT
    j.*,
    a.nama,
    a.no_rekening,
    a.data,
    a.owner_id AS member_owner_id,
    row_number() OVER (PARTITION BY j.anggota_id ORDER BY j.created_at DESC, j.id DESC) AS rn,
    regexp_replace(coalesce(a.data->>'nomor_hp',''), '[^0-9]', '', 'g') AS digits
  FROM public.kolektibilitas_janji_bayar j
  JOIN public.kolektibilitas_anggota a
    ON a.id = j.anggota_id AND a.cabang_id = j.cabang_id
)
INSERT INTO public.pengingat_excel_janji_bayar
  (cabang_id, owner_id, source_row_id, produk, kategori, nama, nomor_hp,
   data_snapshot, tanggal_janji, status, dibuat_oleh, created_at, updated_at, catatan)
SELECT
  l.cabang_id,
  l.member_owner_id,
  NULL,
  'kolektibilitas',
  'kolektibilitas',
  l.nama,
  CASE
    WHEN left(l.digits,2)='00' THEN CASE WHEN substr(l.digits,3) ~ '^[0-9]{8,13}$' THEN '62'||substr(l.digits,3) ELSE NULL END
    WHEN left(l.digits,1)='0' THEN CASE WHEN substr(l.digits,2) ~ '^[0-9]{8,13}$' THEN '62'||substr(l.digits,2) ELSE NULL END
    WHEN left(l.digits,2)='62' THEN CASE WHEN l.digits ~ '^62[0-9]{8,13}$' THEN l.digits ELSE NULL END
    WHEN left(l.digits,1)='8' THEN CASE WHEN l.digits ~ '^8[0-9]{8,12}$' THEN '62'||l.digits ELSE NULL END
    ELSE NULL
  END,
  coalesce(l.data,'{}'::jsonb) ||
    jsonb_build_object(
      'nama', l.nama,
      'no_rekening', l.no_rekening,
      'nomor_hp', CASE
        WHEN left(l.digits,2)='00' THEN CASE WHEN substr(l.digits,3) ~ '^[0-9]{8,13}$' THEN '62'||substr(l.digits,3) ELSE NULL END
        WHEN left(l.digits,1)='0' THEN CASE WHEN substr(l.digits,2) ~ '^[0-9]{8,13}$' THEN '62'||substr(l.digits,2) ELSE NULL END
        WHEN left(l.digits,2)='62' THEN CASE WHEN l.digits ~ '^62[0-9]{8,13}$' THEN l.digits ELSE NULL END
        WHEN left(l.digits,1)='8' THEN CASE WHEN l.digits ~ '^8[0-9]{8,12}$' THEN '62'||l.digits ELSE NULL END
        ELSE NULL
      END,
      'alamat', coalesce(l.data->>'alamat',''),
      '_kolektibilitas_anggota_id', l.anggota_id
    ),
  l.tanggal_janji,
  CASE WHEN l.rn=1 THEN 'aktif' ELSE 'dibatalkan' END,
  l.owner_id,
  l.created_at,
  now(),
  coalesce(l.catatan,'')
FROM legacy l
WHERE NOT EXISTS (
  SELECT 1 FROM public.pengingat_excel_janji_bayar p
  WHERE p.produk='kolektibilitas'
    AND p.data_snapshot->>'_kolektibilitas_anggota_id'=l.anggota_id::text
    AND p.created_at=l.created_at
);
