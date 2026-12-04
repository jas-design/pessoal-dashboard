-- Candidate applied only after authorization. This installs no delegation.
begin;

create table financial_private.kawana_12a3_delegations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  delegate_id uuid not null references auth.users(id),
  membership_created_at timestamptz not null,
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz,
  check (delegate_id <> granted_by),
  check ((revoked_at is null) = (revoked_by is null))
);
create unique index kawana_12a3_one_active_delegation
  on financial_private.kawana_12a3_delegations(company_id,delegate_id) where revoked_at is null;
alter table financial_private.kawana_12a3_delegations enable row level security;
revoke all on financial_private.kawana_12a3_delegations from public,anon,authenticated,service_role;

create function public.finance_manage_kawana_12a3_delegate(p_company_id uuid,p_delegate_id uuid,p_grant boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  membership_at timestamptz;
begin
  if actor is null or p_delegate_id is null or p_delegate_id=actor or p_grant is null then
    raise exception 'Delegacao 12A.3 invalida';
  end if;
  perform 1 from public.companies c where c.id=p_company_id and c.owner_id=actor
    and c.name='Kawana' and c.is_active for share;
  if not found then raise exception 'Somente o proprietario pode gerir a delegacao 12A.3'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('kawana-12a3-delegate:'||p_company_id::text||':'||p_delegate_id::text,0));

  if not p_grant then
    update financial_private.kawana_12a3_delegations
    set revoked_at=now(),revoked_by=actor
    where company_id=p_company_id and delegate_id=p_delegate_id and revoked_at is null;
    return false;
  end if;

  select m.created_at into membership_at from public.company_members m
    where m.company_id=p_company_id and m.user_id=p_delegate_id and m.role='admin'
    for share;
  if not found then raise exception 'Administrador sem vinculo valido nesta unidade'; end if;
  update financial_private.kawana_12a3_delegations
    set revoked_at=now(),revoked_by=actor
    where company_id=p_company_id and delegate_id=p_delegate_id and revoked_at is null
      and (membership_created_at is distinct from membership_at or granted_by is distinct from actor);
  insert into financial_private.kawana_12a3_delegations(company_id,delegate_id,membership_created_at,granted_by)
    values(p_company_id,p_delegate_id,membership_at,actor)
    on conflict(company_id,delegate_id) where revoked_at is null do nothing;
  return true;
end $$;
revoke all on function public.finance_manage_kawana_12a3_delegate(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.finance_manage_kawana_12a3_delegate(uuid,uuid,boolean) to authenticated;

create function public.finance_can_reconcile_kawana_12a3(p_company_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.companies c where c.id=p_company_id and c.name='Kawana' and c.is_active
    and (c.owner_id=(select auth.uid()) or exists(
      select 1 from financial_private.kawana_12a3_delegations g join public.company_members m
        on m.company_id=g.company_id and m.user_id=g.delegate_id and m.created_at=g.membership_created_at
      where g.company_id=c.id and g.delegate_id=(select auth.uid()) and m.role='admin'
        and g.granted_by=c.owner_id and g.revoked_at is null
    ))
  );
$$;
revoke all on function public.finance_can_reconcile_kawana_12a3(uuid) from public,anon,authenticated,service_role;
grant execute on function public.finance_can_reconcile_kawana_12a3(uuid) to authenticated;

-- Keep the existing manifest, publication, idempotence and technical rejection gates.
-- Fail transactionally if the deployed function differs from the tested contract.
do $patch$
declare
  definition text := replace(pg_catalog.pg_get_functiondef(
    'public.finance_supersede_kawana_12a3(uuid,uuid,text,date,jsonb,text)'::regprocedure), E'\r\n', E'\n');
  original text[] := array[
    'actor uuid := auth.uid();',
    $old$if jsonb_array_length(p_rows) <> 4 or octet_length(p_rows::text) > 12000 or not exists (
    select 1 from public.companies c
    where c.id = p_company_id and c.owner_id = actor and c.is_active and c.name = 'Kawana'
  ) then raise exception 'Escopo 12A.3 invalido'; end if;$old$,
    'doc.owner_id is distinct from actor',
    'old_fact.owner_id is distinct from actor',
    'replacement.owner_id is distinct from actor',
    'actor, doc.id, p_etag, p_company_id',
    'a.actor_id = actor and a.event_type'
  ];
  revised text[] := array[
    E'actor uuid := auth.uid();\n  source_owner uuid;',
    $new$select c.owner_id into source_owner from public.companies c
  where c.id=p_company_id and c.name='Kawana' and c.is_active for share;
  if source_owner is null or jsonb_array_length(p_rows) <> 4 or octet_length(p_rows::text) > 12000 then
    raise exception 'Escopo 12A.3 invalido';
  end if;
  if actor is distinct from source_owner then
    perform 1
    from financial_private.kawana_12a3_delegations g
    join public.company_members m on m.company_id=g.company_id and m.user_id=g.delegate_id
      and m.created_at=g.membership_created_at
    where g.company_id=p_company_id and g.delegate_id=actor and g.granted_by=source_owner
      and g.revoked_at is null and m.role='admin'
    for share of g,m;
    if not found then raise exception 'Delegacao 12A.3 ausente ou revogada'; end if;
  end if;$new$,
    'doc.owner_id is distinct from source_owner',
    'old_fact.owner_id is distinct from source_owner',
    'replacement.owner_id is distinct from source_owner',
    'source_owner, doc.id, p_etag, p_company_id',
    'a.actor_id = old_fact.reviewed_by and a.event_type'
  ];
  idx integer;
begin
  for idx in 1..cardinality(original) loop
    original[idx] := replace(original[idx],E'\r\n',E'\n');
    revised[idx] := replace(revised[idx],E'\r\n',E'\n');
    if length(definition)-length(replace(definition,original[idx],'')) <> length(original[idx]) then
      raise exception 'Contrato de supersessao inesperado, trecho %', idx;
    end if;
    definition := replace(definition,original[idx],revised[idx]);
  end loop;
  execute definition;
end
$patch$;
commit;
