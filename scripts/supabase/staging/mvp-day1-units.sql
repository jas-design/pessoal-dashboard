-- Run only after authorization and after installing document_mvp_catalog.
begin;
do $$
declare
  owner uuid;
  units constant text[] := array['Lábia','FSC Consolidado','FSC PF','FSC Offshore','IRPF - FSC','Tributário'];
begin
  lock table public.companies in share row exclusive mode;
  select owner_id into strict owner from public.companies where name='Kawana' and is_active;
  if owner is null or not exists(select 1 from auth.users where id=owner) then
    raise exception 'MVP owner missing';
  end if;
  if exists (
    select 1 from public.companies c where c.name=any(units)
      and (c.owner_id is distinct from owner or not coalesce(c.is_active,false))
  ) or exists (
    select 1 from public.companies c where c.name=any(units) group by c.name having count(*)>1
  ) then raise exception 'MVP unit ownership conflict'; end if;

  insert into public.companies(owner_id,name,is_active)
  select owner,u.name,true from unnest(units) u(name)
  where not exists(select 1 from public.companies c where c.owner_id=owner and c.name=u.name);

  -- Existing owner access is authoritative. Never copy memberships to other units.
  with classified as materialized (
    select v.id,v.source_etag,c.id as target_company,v.unit,
      jsonb_build_object('folder',v.root,'category',v.folder_kind,'family',v.family,
        'priority',v.priority,'year',v.classified_year,'month',v.classified_month,
        'route',v.route,'source_etag',v.source_etag) as label
    from public.document_mvp_catalog v
    left join public.companies c on c.name=v.unit and c.owner_id=v.owner_id and c.is_active
    where v.owner_id=owner and v.root is not null
      and v.route not in ('unmapped','period_conflict')
  )
  update public.documents d set
    company_id=coalesce(d.company_id,v.target_company),
    metadata=jsonb_set(coalesce(d.metadata,'{}'::jsonb),'{automation_mvp}',v.label,true)
  from classified v
  where d.id=v.id and d.owner_id=owner and not d.is_deleted
    and d.source_etag is not distinct from v.source_etag
    and (v.unit is null or d.company_id is null or d.company_id=v.target_company)
    and (d.company_id is distinct from coalesce(d.company_id,v.target_company)
         or d.metadata->'automation_mvp' is distinct from v.label);
end
$$;
commit;
