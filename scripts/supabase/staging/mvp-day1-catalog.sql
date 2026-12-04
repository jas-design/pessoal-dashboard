-- Candidate for explicit authorization. The marked SELECT also powers the read-only dry-run.
begin;
create view public.document_mvp_catalog with (security_invoker=true) as
-- BEGIN CLASSIFIER
with mapping(root, unit, folder_kind, folder_priority) as (values
 ('kawana','Kawana','empresa','P1'), ('labia','Lábia','empresa','P1'),
 ('fsc consolidado','FSC Consolidado','consolidado','P1'), ('fsc pf','FSC PF','pessoal','P1'),
 ('fsc offshore','FSC Offshore','offshore','P1'), ('irpf - fsc','IRPF - FSC','tributario pessoal','P2'),
 ('tributario - irpf e dcbe','Tributário','tributario','P2'),
 ('_docs patrimoniais (mover)',null,'patrimonial','P3'),
 ('_docs trabalho (mover)',null,'administrativo','P3'),
 ('caixa de entrada (para categorizar)',null,'a classificar','P3')
), normalized as (
 select d.id,d.owner_id,d.company_id,d.source_etag,d.file_size,d.processing_status,
   d.period_year,d.period_month,d.provider,d.external_drive_id,d.external_file_id,
   d.source_modified_at,d.metadata->'text_ingestion' as ingestion,
   (nullif(btrim(d.extracted_text),'') is not null) as has_text,
   translate(lower(normalize(coalesce(d.file_name,''), NFC)),'áàãâäéêíóõôúüç','aaaaaeeiooouuc') as name,
   translate(lower(normalize(coalesce(d.category,'')||' '||coalesce(d.subcategory,''),NFC)),'áàãâäéêíóõôúüç','aaaaaeeiooouuc') as category,
   translate(lower(normalize(coalesce(d.source_path,''), NFC)),'áàãâäéêíóõôúüç','aaaaaeeiooouuc') as path,
   translate(lower(normalize(coalesce(f.source_path,''),NFC)),'áàãâäéêíóõôúüç','aaaaaeeiooouuc') as folder_path
 from public.documents d
 left join lateral (
   select f.source_path from public.onedrive_folders f
   where f.owner_id=d.owner_id and f.external_drive_id=d.external_drive_id
     and f.external_folder_id=d.parent_folder_id and not f.is_deleted
   order by f.id limit 1
 ) f on true
 where not d.is_deleted
), roots as (
 select n.*,
   case when path like '/drive/root:/deskboard kpis/%' then nullif(split_part(path,'/',5),'') end as path_root,
   case when folder_path like '/deskboard kpis/%' then nullif(split_part(folder_path,'/',3),'') end as id_root,
   regexp_match(name,'(?:^|[^0-9])(0[1-9]|1[0-2])[._ -](20[0-9]{2})(?:[^0-9]|$)') as name_period,
   regexp_match(path,'/(20[0-9]{2})(?:/|$)') as path_period
 from normalized n
), typed as (
 select r.*,m.root,m.unit,m.folder_kind,m.folder_priority,
   coalesce(r.name_period[2]::int,r.period_year,r.path_period[1]::int) as classified_year,
   coalesce(r.name_period[1]::int,r.period_month) as classified_month,
   (r.name_period[2]::int is not null and
      ((r.period_year is not null and r.period_year<>r.name_period[2]::int)
       or (r.period_month is not null and r.period_month<>r.name_period[1]::int)
       or (r.path_period[1] is not null and r.path_period[1]<>r.name_period[2])))
    or (r.period_year is not null and r.path_period[1] is not null
        and r.period_year<>r.path_period[1]::int) as period_conflict,
   case
    when name ~ '(^|[^a-z])(teste|copia|backup)([^a-z]|$)|2[ªa]?[ -]*via|comprovante|recibo'
      then 'secundario'
    when name ~ 'relatorio gerencial|fluxo de caixa|balancete|balanco|posicao patrimonial|posicao de investimento|extrato consolidado|relatorio consolidado|(^|[^a-z])dre([^a-z]|$)'
      then 'indicador'
    when name ~ 'declaracao|informe|extrato|contrato|dcbe|irpf'
      or category ~ 'tributari|investimento|contrato' then 'complementar'
    else 'generico' end as family
 from roots r left join mapping m on m.root=coalesce(r.id_root,r.path_root)
 and r.provider='onedrive' and (r.id_root is null or r.path_root is null or r.id_root=r.path_root)
), ranked as (
 select t.*,
   case when folder_priority is null or folder_priority='P3' or family='secundario' then 'P3'
        when family='indicador' and folder_priority='P1' then 'P1'
        when family in ('indicador','complementar') then 'P2' else 'P3' end as priority,
   case when name ~ '\.pdf$' and ingestion->>'source_etag'=source_etag
          and ingestion->>'status'='needs_ocr' then 'ocr'
        when name ~ '\.pdf$' then 'pdf'
        when name ~ '\.(xlsx|xls|csv)$' then 'spreadsheet' end as text_route
 from typed t
), routed as (
 select r.*,
   case when root is null then 'unmapped'
        when period_conflict then 'period_conflict'
        when priority='P3' then 'catalog_only'
        when has_text and processing_status='completed' then 'reuse_text'
        when processing_status is distinct from 'pending' then 'existing_status'
        when text_route is null or file_size is null or file_size not between 1 and 8388608
          or external_file_id is null or external_drive_id is null
          or nullif(source_etag,'') is null then 'unsupported'
        when root='kawana' and name ~ '^(0[1-8])\.2026 relatorio gerencial kawana\.xlsx$'
          and period_year=2026 and period_month=classified_month
          and exists(select 1 from public.companies c where c.id=r.company_id
            and c.owner_id=r.owner_id and c.name='Kawana' and c.is_active)
          and not exists(select 1 from public.financial_extracted_rows f
            where f.document_id=r.id and f.source_etag=r.source_etag) then 'financial'
        when family='indicador' and name ~ '\.xlsx$' and text_route='spreadsheet' then 'financial_layout_review'
        else text_route end as route
 from ranked r
)
select r.id,r.owner_id,r.company_id,r.source_etag,r.has_text,r.root,r.unit,r.folder_kind,
 r.folder_priority,r.priority,r.family,r.classified_year,r.classified_month,
 r.id_root is not null and r.id_root=r.root as mapped_by_folder_id,
 exists(select 1 from public.companies c where c.id=r.company_id and c.owner_id=r.owner_id
   and c.name=r.unit and c.is_active) as unit_bound,
 (select c.id from public.companies c where c.owner_id=r.owner_id and c.name=r.unit and c.is_active
   and (r.company_id is null or c.id=r.company_id) order by c.id limit 1) as target_company_id,
 r.route,r.source_modified_at,
 case when r.route='pdf' and pj.source_etag=r.source_etag then
   case when pj.attempts>=3 then 'retry_exhausted' else pj.error_code end
 when r.route in ('spreadsheet','ocr') and cj.source_etag=r.source_etag then
   case when cj.error_code='content_limit' then 'content_limit'
        when cj.attempts>=3 then 'retry_exhausted' else cj.error_code end
 end as queue_issue,
 case when r.route='pdf' then
   (pj.document_id is null or pj.source_etag is distinct from r.source_etag
      or (pj.status='failed' and pj.attempts<3 and pj.updated_at<now()-interval '15 minutes'))
   and (r.ingestion->>'source_etag' is distinct from r.source_etag
      or coalesce(r.ingestion->>'status','') not in ('extracted','needs_ocr'))
 when r.route in ('spreadsheet','ocr') then
   (cj.document_id is null or cj.source_etag is distinct from r.source_etag
      or (cj.status='failed' and cj.attempts<3 and cj.updated_at<now()-interval '15 minutes'
           and cj.error_code is distinct from 'content_limit'))
 when r.route='financial' then true
 else false end as claimable
from routed r
left join public.document_text_jobs pj on pj.document_id=r.id
left join public.document_content_jobs cj on cj.document_id=r.id
-- END CLASSIFIER
;
revoke all on public.document_mvp_catalog from public,anon,authenticated;
grant select on public.document_mvp_catalog to service_role;
commit;
