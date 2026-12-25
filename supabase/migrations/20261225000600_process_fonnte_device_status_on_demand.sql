create or replace function public.status_perangkat_fonnte(p_cabang_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r record;
begin
  if not exists (
    select 1 from public.cabang c
     where c.id=p_cabang_id
       and (c.owner_id=auth.uid() or c.auth_user_id=auth.uid()
            or c.id=nullif(auth.jwt()->'app_metadata'->>'cabang_id','')::uuid)
  ) then
    raise exception 'Cabang tidak ditemukan atau akses tidak diizinkan.';
  end if;

  -- Process Fonnte responses during status checks so device refresh does not
  -- have to wait for the next cron execution.
  perform private.proses_konfigurasi_webhook_fonnte();

  select f.device_number,f.status,f.last_error,f.updated_at
    into r from private.fonnte_status_config f where f.cabang_id=p_cabang_id;

  if not found then
    return jsonb_build_object('status','not_configured',
      'message','Konfigurasi perangkat belum tersedia.');
  end if;

  return jsonb_build_object(
    'status',r.status,
    'device_number',r.device_number,
    'last_error',r.last_error,
    'updated_at',r.updated_at
  );
end;
$function$;

revoke all on function public.status_perangkat_fonnte(uuid) from public, anon;
grant execute on function public.status_perangkat_fonnte(uuid) to authenticated;
