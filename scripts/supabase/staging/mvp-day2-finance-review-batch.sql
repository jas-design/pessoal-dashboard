-- Candidate for an independently authorized review window. No publication.
begin;
create function public.finance_review_kawana_month_batch(
 p_company_id uuid,p_month date,p_items jsonb,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 item record;
 fact public.financial_extracted_rows%rowtype;
 source_document uuid;
 source_etag text;
 metrics text[] := array[]::text[];
 approved integer := 0;
 changed integer := 0;
 amounts jsonb := '{}'::jsonb;
begin
 if actor is null or p_month is null or p_month not between date '2026-01-01' and date '2026-08-01'
    or extract(day from p_month)<>1 or coalesce(length(btrim(p_reason)),0) not between 8 and 500
    or jsonb_typeof(p_items) is distinct from 'array' or octet_length(p_items::text)>4000
    or not coalesce(public.company_can_decide_financial_review(p_company_id),false)
    or not exists(select 1 from public.companies c where c.id=p_company_id and c.name='Kawana' and c.is_active) then
   raise exception 'review_scope_invalid';
 end if;
 if jsonb_array_length(p_items)<>4 then raise exception 'expected_four_facts'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_company_id::text||':'||p_month::text,0));
 if exists(select 1 from public.financial_monthly_metrics_published
           where company_id=p_company_id and period_month=p_month) then
   raise exception 'already_published';
 end if;
 for item in select * from jsonb_to_recordset(p_items) i(id uuid,expected_revision integer) order by id loop
   select f.* into fact from public.financial_extracted_rows f where f.id=item.id for update;
   if not found or item.expected_revision is null or item.expected_revision<0
      or fact.company_id is distinct from p_company_id or fact.period_month is distinct from p_month
      or fact.contract_version is distinct from 2 or fact.currency is distinct from 'BRL'
      or fact.logical_key is null or fact.amount is null
      or fact.metric is null or fact.metric not in ('revenue','expense','net_result','cash_available')
      or fact.metric=any(metrics)
      or not exists(select 1 from public.documents d where d.id=fact.document_id and not d.is_deleted
                    and d.owner_id=fact.owner_id and d.company_id=p_company_id and d.source_etag=fact.source_etag) then
      raise exception 'fact_identity_invalid';
   end if;
   if source_document is null then source_document:=fact.document_id; source_etag:=fact.source_etag;
   elsif fact.document_id is distinct from source_document or fact.source_etag is distinct from source_etag then
      raise exception 'mixed_source_versions';
   end if;
   metrics:=array_append(metrics,fact.metric);
   amounts:=amounts||jsonb_build_object(fact.metric,fact.amount);
   if fact.review_status='approved' and fact.reviewed_by=actor
      and fact.review_revision=item.expected_revision+1 and fact.review_note=btrim(p_reason) then
     approved:=approved+1;
   elsif (public.finance_review_decide(fact.id,'approve',p_reason,item.expected_revision)->>'success')='true' then
     approved:=approved+1;
     changed:=changed+1;
   else
     raise exception 'review_not_confirmed';
   end if;
 end loop;
 if (amounts->>'revenue')::numeric-(amounts->>'expense')::numeric
      is distinct from (amounts->>'net_result')::numeric then
   raise exception 'monthly_values_do_not_reconcile';
 end if;
 return jsonb_build_object('approved',approved,'changed',changed,'period',p_month);
end $$;
revoke all on function public.finance_review_kawana_month_batch(uuid,date,jsonb,text) from public,anon,authenticated;
grant execute on function public.finance_review_kawana_month_batch(uuid,date,jsonb,text) to authenticated;
commit;
