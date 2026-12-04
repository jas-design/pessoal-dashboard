-- A lease prevents overlapping workflow 14 runs. Existing queue claims remain authoritative.
begin;
create table public.document_mvp_batch_leases (
 owner_id uuid primary key,
 token uuid not null,
 expires_at timestamptz not null
);
alter table public.document_mvp_batch_leases enable row level security;
revoke all on public.document_mvp_batch_leases from public,anon,authenticated;
grant select,insert,update,delete on public.document_mvp_batch_leases to service_role;

create function public.document_mvp_begin_batch(p_owner_id uuid, p_routes text[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 token uuid := gen_random_uuid();
 picked jsonb;
begin
 if p_owner_id is null or coalesce(cardinality(p_routes),0) not between 1 and 4
    or not p_routes <@ array['financial','pdf','spreadsheet','ocr']::text[] then
   raise exception 'invalid_mvp_batch';
 end if;
 if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||p_owner_id::text,0))
    or exists(select 1 from public.document_mvp_batch_leases l where l.owner_id=p_owner_id and l.expires_at>now()) then
   return jsonb_build_object('status','busy');
 end if;

 with lanes as materialized (
   select v.*,row_number() over(partition by route order by priority,classified_year desc nulls last,id) as lane_rank
   from public.document_mvp_catalog v where v.owner_id=p_owner_id and v.claimable
      and v.target_company_id is not null and v.route=any(p_routes)
 ), candidates as materialized (
   select * from lanes where route<>'ocr' or lane_rank<=2
   order by priority,classified_year desc nulls last,id limit 10
 ), bound as (
   update public.documents d set company_id=v.target_company_id,
     metadata=jsonb_set(coalesce(d.metadata,'{}'::jsonb),'{automation_mvp}',
       jsonb_build_object('folder',v.root,'category',v.folder_kind,'family',v.family,'priority',v.priority,
         'year',v.classified_year,'month',v.classified_month,'route',v.route,'source_etag',v.source_etag),true)
   from candidates v where d.id=v.id and d.owner_id=p_owner_id and not d.is_deleted
     and d.source_etag=v.source_etag and d.processing_status='pending'
     and (d.company_id is null or d.company_id=v.target_company_id)
   returning d.id
 )
 select jsonb_agg(jsonb_build_object('id',v.id,'source_etag',v.source_etag,'route',v.route)
   order by v.priority,v.classified_year desc nulls last,v.id)
 into picked from candidates v join bound b using(id);
 if picked is null then return jsonb_build_object('status','empty'); end if;
 insert into public.document_mvp_batch_leases(owner_id,token,expires_at) values(p_owner_id,token,now()+interval '61 minutes')
 on conflict(owner_id) do update set token=excluded.token,expires_at=excluded.expires_at;
 return jsonb_build_object('status','ready','token',token,'items',picked);
end $$;

create function public.document_mvp_finish_batch(p_owner_id uuid, p_token uuid)
returns boolean language sql security invoker set search_path='' as $$
 with released as (delete from public.document_mvp_batch_leases where owner_id=p_owner_id and token=p_token returning 1)
 select exists(select 1 from released);
$$;
revoke all on function public.document_mvp_begin_batch(uuid,text[]) from public,anon,authenticated;
revoke all on function public.document_mvp_finish_batch(uuid,uuid) from public,anon,authenticated;
grant execute on function public.document_mvp_begin_batch(uuid,text[]) to service_role;
grant execute on function public.document_mvp_finish_batch(uuid,uuid) to service_role;
commit;
