-- One additional attempt for a proven correction on an exact exhausted version.
create table public.document_content_recoveries (
  document_id uuid not null references public.documents(id),
  source_etag text not null,
  owner_id uuid not null,
  claim_id uuid not null unique,
  prior_job jsonb not null,
  prior_text_ingestion jsonb,
  prior_processing_status text,
  prior_indexed_for_ai boolean,
  original_sha256 text not null check (original_sha256 ~ '^[a-f0-9]{64}$'),
  correction text not null check (correction in ('worker_fix','container_fix','ocr_fix')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'processing' check (status in ('processing','extracted','failed','stale')),
  execution_id text not null,
  primary key(document_id,source_etag)
);
alter table public.document_content_recoveries enable row level security;
revoke all on public.document_content_recoveries from public,anon,authenticated;
grant select,insert,update on public.document_content_recoveries to service_role;

create function public.document_content_recover_claim(
  p_owner_id uuid,p_document_id uuid,p_source_etag text,p_sha256 text,p_correction text,p_execution_id text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  d public.documents%rowtype;
  j public.document_content_jobs%rowtype;
  token uuid := gen_random_uuid();
begin
  if p_owner_id is null or p_document_id is null or nullif(p_source_etag,'') is null
    or coalesce(p_sha256,'') !~ '^[a-f0-9]{64}$'
    or p_correction is null or p_correction not in ('worker_fix','container_fix','ocr_fix')
    or nullif(btrim(p_execution_id),'') is null or length(p_execution_id)>100 then
    raise exception 'invalid_recovery';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('document-content:'||p_owner_id::text,0))
    or exists(select 1 from public.document_content_jobs where owner_id=p_owner_id and status='processing'
       and claimed_at>now()-interval '10 minutes') then
    return jsonb_build_object('has_document',false,'reason','busy');
  end if;
  select * into d from public.documents where id=p_document_id and owner_id=p_owner_id for update;
  if not found or d.is_deleted or d.provider is distinct from 'onedrive' or d.source_etag is distinct from p_source_etag
    or d.file_size is null or d.file_size not between 1 and 8388608
    or d.external_drive_id is null or d.external_file_id is null
    or d.source_path is null or d.source_path not like '/drive/root:/Deskboard KPIs/%'
    or nullif(d.extracted_text,'') is not null then
    return jsonb_build_object('has_document',false,'reason','source_ineligible');
  end if;
  select * into j from public.document_content_jobs where document_id=p_document_id for update;
  if not found or j.owner_id is distinct from p_owner_id or j.source_etag is distinct from p_source_etag
    or j.status<>'failed' or j.attempts<>3 or j.error_code is distinct from 'extraction_failed'
    or j.kind not in ('xlsx','ocr') then
    return jsonb_build_object('has_document',false,'reason','job_ineligible');
  end if;
  if exists(select 1 from public.document_content_recoveries where document_id=d.id and source_etag=d.source_etag) then
    return jsonb_build_object('has_document',false,'reason','recovery_already_used');
  end if;
  insert into public.document_content_recoveries(document_id,source_etag,owner_id,claim_id,prior_job,
    prior_text_ingestion,prior_processing_status,prior_indexed_for_ai,original_sha256,correction,execution_id)
  values(d.id,d.source_etag,d.owner_id,token,to_jsonb(j),d.metadata->'text_ingestion',
    d.processing_status,d.indexed_for_ai,p_sha256,p_correction,p_execution_id);
  update public.document_content_jobs set claim_id=token,status='processing',claimed_at=now(),updated_at=now(),
    completed_at=null,execution_id=p_execution_id where document_id=d.id;
  return jsonb_build_object('has_document',true,'claim_id',token,'document_id',d.id,
    'source_etag',d.source_etag,'kind',j.kind,'attempt_number',4);
end
$$;

create function public.document_content_recover_complete(
  p_document_id uuid,p_source_etag text,p_claim_id uuid,p_status text,p_text text,p_metadata jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  r public.document_content_recoveries%rowtype;
  result jsonb;
begin
  select * into r from public.document_content_recoveries where document_id=p_document_id
    and source_etag=p_source_etag and claim_id=p_claim_id for update;
  if not found then raise exception 'recovery_claim_mismatch'; end if;
  if r.status<>'processing' then
    return jsonb_build_object('success',true,'status',r.status,'already_completed',true);
  end if;
  if p_status='extracted' and (p_metadata->>'sha256' is distinct from r.original_sha256
    or r.started_at<now()-interval '10 minutes') then raise exception 'invalid_recovery_provenance'; end if;
  result := public.document_content_complete(p_document_id,p_claim_id,p_source_etag,p_status,
    p_text,p_metadata,r.execution_id);
  update public.document_content_recoveries set status=result->>'status',completed_at=now()
  where document_id=p_document_id and source_etag=p_source_etag;
  return result;
end
$$;
revoke all on function public.document_content_recover_claim(uuid,uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.document_content_recover_complete(uuid,text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.document_content_recover_claim(uuid,uuid,text,text,text,text) to service_role;
grant execute on function public.document_content_recover_complete(uuid,text,uuid,text,text,jsonb) to service_role;
