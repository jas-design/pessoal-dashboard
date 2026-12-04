-- Authorization required before installing on a hosted database.
begin;
create function public.document_text_preview(p_id uuid, p_company_id uuid, p_source text)
returns table (excerpt text, truncated boolean)
language sql stable security invoker set search_path = ''
as $$
  select pg_catalog.left(d.extracted_text, 4000),
         pg_catalog.char_length(d.extracted_text) > 4000
  from public.documents d
  where d.id = p_id and d.company_id is not distinct from p_company_id
    and d.source = p_source and not d.is_deleted
    and (select auth.uid()) is not null;
$$;
revoke all on function public.document_text_preview(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.document_text_preview(uuid,uuid,text) to authenticated;
commit;
