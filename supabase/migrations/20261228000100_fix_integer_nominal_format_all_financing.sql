CREATE OR REPLACE FUNCTION private.format_nominal_idr(p_value text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE
  v_raw text;
  v_comma integer;
  v_dot integer;
  v_last integer;
  v_count integer;
  v_tail integer;
  v_digits_before integer;
  v_decimal integer := 0;
  v_integer text;
  v_digits text;
  v_number numeric;
BEGIN
  IF p_value IS NULL OR btrim(p_value) = '' THEN RETURN ''; END IF;

  v_raw := regexp_replace(btrim(p_value), '[^0-9,.-]', '', 'g');
  IF v_raw = '' OR v_raw !~ '[0-9]' THEN RETURN p_value; END IF;

  v_comma := length(v_raw) - strpos(reverse(v_raw), ',') + 1;
  IF strpos(v_raw, ',') = 0 THEN v_comma := 0; END IF;
  v_dot := length(v_raw) - strpos(reverse(v_raw), '.') + 1;
  IF strpos(v_raw, '.') = 0 THEN v_dot := 0; END IF;
  v_count := length(v_raw) - length(regexp_replace(v_raw, '[,.]', '', 'g'));

  IF v_comma > 0 AND v_dot > 0 THEN
    v_decimal := greatest(v_comma, v_dot);
  ELSIF v_comma > 0 OR v_dot > 0 THEN
    v_last := greatest(v_comma, v_dot);
    v_tail := length(v_raw) - v_last;
    v_digits_before := length(regexp_replace(left(v_raw, v_last - 1), '[^0-9]', '', 'g'));
    IF v_tail > 0 AND NOT (v_tail = 3 AND (v_count > 1 OR v_digits_before <= 3)) THEN
      v_decimal := v_last;
    END IF;
  END IF;

  v_integer := CASE WHEN v_decimal > 0 THEN left(v_raw, v_decimal - 1) ELSE v_raw END;
  v_integer := regexp_replace(v_integer, '[,.]', '', 'g');
  v_digits := regexp_replace(v_integer, '[^0-9]', '', 'g');
  IF v_digits = '' THEN RETURN '0'; END IF;

  v_number := v_digits::numeric;
  IF left(v_integer, 1) = '-' THEN v_number := -v_number; END IF;

  RETURN CASE WHEN v_number < 0 THEN '-' ELSE '' END ||
    replace(to_char(abs(v_number), 'FM999,999,999,999,999,999,999,999,999,990'), ',', '.');
END;
$function$;