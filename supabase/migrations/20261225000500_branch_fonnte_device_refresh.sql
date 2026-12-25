create or replace function public.perbarui_perangkat_fonnte(p_cabang_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner uuid;
  v_secret_name text;
  v_token text;
  v_request_id bigint;
  v_origin text;
begin
  if not exists (
    select 1 from public.cabang c
     where c.id=p_cabang_id
       and (c.owner_id=auth.uid() or c.auth_user_id=auth.uid()
            or c.id=nullif(auth.jwt()->'app_metadata'->>'cabang_id','')::uuid)
  ) then
    raise exception 'Cabang tidak ditemukan atau akses tidak diizinkan.';
  end if;
  select cn.owner_id,cn.secret_name into v_owner,v_secret_name
    from public.cabang c
    join public.cabang_notifikasi cn
      on cn.cabang_id=c.id
     and cn.owner_id=coalesce(c.owner_id,c.auth_user_id)
     and cn.fonnte_aktif=true
   where c.id=p_cabang_id;
  if not found then
    return jsonb_build_object('status','not_configured','message','Token Fonnte cabang belum disimpan atau belum diaktifkan.');
  end if;
  select s.decrypted_secret into v_token
    from vault.decrypted_secrets s where s.name=v_secret_name limit 1;
  if coalesce(v_token,'')='' then
    return jsonb_build_object('status','not_configured','message','Token Fonnte cabang tidak ditemukan di Vault.');
  end if;
  select f.origin into v_origin from private.fonnte_status_config f where f.cabang_id=p_cabang_id;
  if coalesce(v_origin,'')='' then
    return jsonb_build_object('status','not_ready','message','Buat URL webhook terlebih dahulu sebelum memperbarui perangkat.');
  end if;
  v_request_id := net.http_post(
    url := 'https://api.fonnte.com/device',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','Authorization',v_token),
    timeout_milliseconds := 10000
  );
  update private.fonnte_status_config
     set owner_id=v_owner,profile_request_id=v_request_id,update_request_id=null,
         device_number=null,status='profile_pending',last_error=null,updated_at=now()
   where cabang_id=p_cabang_id;
  return jsonb_build_object('status','profile_pending',
    'message','Identitas perangkat sedang diperiksa dari Fonnte. Setelah itu webhook akan diperbarui otomatis.');
end;
$function$;

create or replace function public.status_perangkat_fonnte(p_cabang_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare r record;
begin
  if not exists (
    select 1 from public.cabang c
     where c.id=p_cabang_id
       and (c.owner_id=auth.uid() or c.auth_user_id=auth.uid()
            or c.id=nullif(auth.jwt()->'app_metadata'->>'cabang_id','')::uuid)
  ) then
    raise exception 'Cabang tidak ditemukan atau akses tidak diizinkan.';
  end if;
  select f.device_number,f.status,f.last_error,f.updated_at into r
    from private.fonnte_status_config f where f.cabang_id=p_cabang_id;
  if not found then
    return jsonb_build_object('status','not_configured','message','Konfigurasi perangkat belum tersedia.');
  end if;
  return jsonb_build_object('status',r.status,'device_number',r.device_number,
    'last_error',r.last_error,'updated_at',r.updated_at);
end;
$function$;

revoke all on function public.perbarui_perangkat_fonnte(uuid) from public, anon;
revoke all on function public.status_perangkat_fonnte(uuid) from public, anon;
grant execute on function public.perbarui_perangkat_fonnte(uuid) to authenticated;
grant execute on function public.status_perangkat_fonnte(uuid) to authenticated;
