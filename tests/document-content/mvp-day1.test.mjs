import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const owner = '10000000-0000-4000-8000-000000000001';
const outsider = '10000000-0000-4000-8000-000000000002';
const kawana = '10000000-0000-4000-8000-000000000003';
const pdf = '10000000-0000-4000-8000-000000000004';
const xlsx = '10000000-0000-4000-8000-000000000005';
const ocr = '10000000-0000-4000-8000-000000000006';
const reused = '10000000-0000-4000-8000-000000000007';
const sql = name => readFile(`scripts/supabase/staging/mvp-day1-${name}.sql`, 'utf8');

test('classifica por pasta, cadastra sem copiar acesso e usa lease por unidade do operador', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      insert into auth.users values ('${owner}'),('${outsider}');
      create table public.companies (id uuid primary key default gen_random_uuid(),owner_id uuid,name text,is_active boolean);
      insert into public.companies values ('${kawana}','${owner}','Kawana',true);
      create table public.company_members(company_id uuid,user_id uuid,role text);
      insert into public.company_members values ('${kawana}','${outsider}','viewer');
      create table public.onedrive_folders(id uuid default gen_random_uuid(), owner_id uuid, external_drive_id text,
        external_folder_id text, source_path text, is_deleted boolean default false);
      insert into public.onedrive_folders(owner_id,external_drive_id,external_folder_id,source_path)
      values ('${owner}','drive','labia','/Deskboard KPIs/Lábia/2024'),
             ('${owner}','drive','pf','/Deskboard KPIs/FSC PF/2025');
      create table public.documents(id uuid primary key,owner_id uuid,company_id uuid,source_etag text default 'v1',
        file_size int default 100,processing_status text default 'pending',period_year int,period_month int,
        provider text default 'onedrive',external_drive_id text default 'drive',external_file_id text default 'graph-id',
        parent_folder_id text,source_modified_at timestamptz default now(),metadata jsonb default '{}',extracted_text text,
        file_name text,category text,subcategory text,source_path text,is_deleted boolean default false);
      insert into public.documents(id,owner_id,file_name,source_path,parent_folder_id)
      values ('${pdf}','${owner}','DRE 02.2024.pdf','/drive/root:/Deskboard KPIs/Lábia/2024','labia'),
        ('${xlsx}','${owner}','Posição patrimonial 02.2024.xlsx','/drive/root:/Deskboard KPIs/Lábia/2024','labia'),
        ('${ocr}','${owner}','Extrato 02.2025.pdf','/drive/root:/Deskboard KPIs/FSC PF/2025','pf'),
        ('${reused}','${owner}','DRE 05.2025.pdf','/drive/root:/Deskboard KPIs/FSC PF/2025','pf');
      update public.documents set processing_status='completed',extracted_text='conteúdo já extraído' where id='${reused}';
      update public.documents set metadata='{"text_ingestion":{"status":"needs_ocr","source_etag":"v1"}}' where id='${ocr}';
      create table public.financial_extracted_rows(document_id uuid,source_etag text);
      create table public.document_text_jobs(document_id uuid,owner_id uuid, source_etag text, status text,
        attempts int, updated_at timestamptz,error_code text);
      create table public.document_content_jobs(like public.document_text_jobs);
      grant select on all tables in schema public to service_role;
      grant update on public.documents to service_role;
      create function public.document_text_claim(p_owner_id uuid) returns jsonb language plpgsql as $$
      declare found_id uuid;
      begin
        update public.document_text_jobs set error_code='retry_exhausted'
        where owner_id=p_owner_id and status='processing' and attempts>=3;
        select x.id into found_id from public.documents x where x.owner_id=p_owner_id order by x.id limit 1;
        return jsonb_build_object('id',found_id);
      end $$;
      create function public.document_content_claim(p_owner_id uuid,p_mode text) returns jsonb language plpgsql as $$
      declare found_id uuid;
      begin
        update public.document_content_jobs set error_code='retry_exhausted'
        where owner_id=p_owner_id and status='processing' and attempts>=3;
        select x.id into found_id from public.documents x where x.owner_id=p_owner_id order by x.id limit 1;
        return jsonb_build_object('id',found_id);
      end $$;
      grant update on public.document_text_jobs,public.document_content_jobs to service_role;
    `);
    await db.exec(await sql('catalog'));
    const classified = (await db.query('select id,route,priority,classified_year,mapped_by_folder_id from public.document_mvp_catalog order by id')).rows;
    assert.deepEqual(classified.map(d => [d.route,d.priority,d.classified_year,d.mapped_by_folder_id]), [
      ['pdf','P1',2024,true], ['financial_layout_review','P1',2024,true],
      ['ocr','P2',2025,true], ['reuse_text','P1',2025,true],
    ]);
    await db.exec(await sql('units'));
    await db.exec(await sql('units'));
    assert.equal((await db.query('select count(*)::int as n from public.companies')).rows[0].n,7);
    assert.equal((await db.query('select count(*)::int as n from public.company_members')).rows[0].n,1);
    await db.exec(await sql('targeted-claims'));
    await db.exec(await sql('batch'));
    await db.exec('set role authenticated');
    await assert.rejects(db.query('select * from public.document_mvp_catalog'), /permission denied/);
    await db.exec('reset role; set role service_role');
    const begin = () => db.query('select public.document_mvp_begin_batch($1,$2) as r',[owner,['pdf','ocr']])
      .then(result => result.rows[0].r);
    const ready = await begin();
    assert.deepEqual(ready.items.map(x=>x.id),[pdf,ocr]);
    assert.deepEqual(await begin(),{status:'busy'});
    const targeted = (id,etag) => db.query('select public.document_text_claim_mvp($1,$2,$3) as r',[owner,id,etag])
      .then(result => result.rows[0].r);
    assert.deepEqual(await targeted(pdf,'v1'),{id:pdf});
    assert.deepEqual(await targeted(pdf,'stale'),{id:null});
    assert.deepEqual(await targeted(xlsx,'v1'),{id:null});
    assert.equal((await db.query('select public.document_mvp_finish_batch($1,$2) as released',[owner,ready.token])).rows[0].released,true);
  } finally {
    await db.close();
  }
});
