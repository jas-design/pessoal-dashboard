import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');

test('busca paginada e prévia limitada respeitam sessão, empresa e origem', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated; create role anon;
      create schema auth;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create table public.documents(id uuid primary key, owner_id uuid, company_id uuid,
        source text, is_deleted boolean, extracted_text text, created_at timestamptz);
      alter table public.documents enable row level security;
      grant select on public.documents to authenticated;
      create policy owner_read on public.documents for select to authenticated using (owner_id = auth.uid());
      insert into public.documents
      select gen_random_uuid(), '00000000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000002','onedrive',false,
        repeat('termo 🙂 ',1000),'2026-11-26'::date
      from generate_series(1,55);
      insert into public.documents values
        ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',
         '00000000-0000-4000-8000-000000000002','onedrive',false,'termo privado','2026-11-26'),
        ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001',
         '00000000-0000-4000-8000-000000000002','onedrive',false,'[0,"A1","s","texto compacto"]','2026-11-26');
    `);
    await db.exec(await readFile('scripts/supabase/staging/document-text-preview.sql','utf8'));
    const company = '00000000-0000-4000-8000-000000000002';
    await db.exec(`set role authenticated; set "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001'`);
    const page = offset => db.query(`select id, source from public.documents
      where company_id=$1 and source='onedrive' and not is_deleted and extracted_text ilike $2
      order by created_at desc,id desc limit 50 offset $3`,[company,'%termo%',offset]);
    const first = (await page(0)).rows;
    const second = (await page(50)).rows;
    assert.equal(first.length, 50);
    assert.equal(second.length, 5);
    assert.equal(new Set([...first,...second].map(row=>row.id)).size,55);
    assert(!Object.hasOwn(first[0],'extracted_text'));
    assert.equal((await db.query(`select id from public.documents where company_id=$1
      and extracted_text ilike '%texto compacto%'`,[company])).rows.length,1);
    const preview = (id=first[0].id, companyId=company, source='onedrive') =>
      db.query('select truncated,char_length(excerpt) as chars from public.document_text_preview($1,$2,$3)',
        [id,companyId,source]).then(result=>result.rows);
    assert.deepEqual(await preview(),[{ truncated:true, chars:4000 }]);
    assert.deepEqual(await preview(undefined,null),[]);
    assert.deepEqual(await preview(undefined,undefined,'supabase'),[]);
    assert.deepEqual(await preview('00000000-0000-4000-8000-000000000003'),[]);
    await db.exec('reset "request.jwt.claim.sub"');
    assert.deepEqual(await preview(),[]);
    await db.exec('reset role; set role anon');
    await assert.rejects(preview(), /permission denied/);
  } finally { await db.close(); }
});
