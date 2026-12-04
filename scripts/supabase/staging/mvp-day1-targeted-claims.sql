-- Clone the installed claim logic so existing 13B/13C schedules retain their RPCs.
-- Exact anchors fail closed if the installed functions drift.
begin;
do $$
declare
  name text;
  signature regprocedure;
  definition text;
  anchor constant text := 'where x.owner_id=p_owner_id';
  expired constant text := 'where owner_id=p_owner_id and status=''processing'' and attempts';
begin
  foreach name in array array['document_text_claim','document_content_claim'] loop
    signature := case name when 'document_text_claim' then
      'public.document_text_claim(uuid)'::regprocedure
      else 'public.document_content_claim(uuid,text)'::regprocedure end;
    definition := pg_get_functiondef(signature);
    if (length(definition)-length(replace(definition,anchor,'')))<>length(anchor)
       or (length(definition)-length(replace(definition,expired,'')))<>length(expired)
       or position('SECURITY DEFINER' in upper(definition))>0 then
      raise exception 'MVP claim definition drift';
    end if;
    definition := regexp_replace(definition,
      '^CREATE OR REPLACE FUNCTION public\.'||name||'\([^)]*\)',
      'CREATE FUNCTION public.'||name||'_mvp(p_owner_id uuid, p_document_id uuid, p_etag text'
      ||case when name='document_content_claim' then ', p_mode text' else '' end||')');
    definition := replace(definition,expired,
      'where owner_id=p_owner_id and document_id=p_document_id and status=''processing'' and attempts');
    definition := replace(definition,anchor,anchor||
      ' and x.id=p_document_id and x.source_etag=p_etag and exists ('||
      'select 1 from public.document_mvp_catalog m where m.id=x.id and m.owner_id=p_owner_id'||
      ' and m.source_etag=p_etag and m.unit_bound and m.claimable and m.route='||
      case when name='document_content_claim' then 'p_mode' else '''pdf''' end||')');
    execute definition;
  end loop;
end
$$;
revoke all on function public.document_text_claim_mvp(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.document_content_claim_mvp(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.document_text_claim_mvp(uuid,uuid,text) to service_role;
grant execute on function public.document_content_claim_mvp(uuid,uuid,text,text) to service_role;
commit;
