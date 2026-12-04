import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the private backup directory');
const draft = JSON.parse(await readFile(join(directory,'mvp-14.local.json'),'utf8'));
const read = draft.nodes.find(node => node.name === 'Read classified candidates');
const owner = read?.parameters.jsonBody.match(/p_owner_id:"([a-f0-9-]{36})"/)?.[1];
if (draft.active || !owner || !read.credentials || !read.parameters.url.endsWith('/document_mvp_begin_batch')) {
  throw new Error('Unexpected 14 baseline');
}
const code = `const routeAApproved = false;
return routeAApproved ? [{json:{}}] : [];`;
const operations = [
  { type:'addNode',node:{ id:randomUUID(),name:'Rota A autorizada?',type:'n8n-nodes-base.code',typeVersion:2,
    position:[240,-275],parameters:{jsCode:code} } },
  { type:'addNode',node:{ id:randomUUID(),name:'Reaproveitar texto P1',type:'n8n-nodes-base.httpRequest',typeVersion:4.2,
    position:[460,-275],credentials:read.credentials,parameters:{
      ...read.parameters,
      url:read.parameters.url.replace('document_mvp_begin_batch','document_mvp_process_text'),
      jsonBody:JSON.stringify({p_owner_id:owner,p_limit:10}),
      options:{timeout:45000},
    } } },
  ...['Manual pilot','Every 5 minutes'].map(source=>({type:'addConnection',source,target:'Rota A autorizada?'})),
  {type:'addConnection',source:'Rota A autorizada?',target:'Reaproveitar texto P1'},
  {type:'addNodeGroup',name:'Rota A · textos armazenados',nodeNames:['Rota A autorizada?','Reaproveitar texto P1'],
    description:'Processa textos P1 versionados em até dez itens usando a fila durável.'},
];
await writeFile(join(directory,'mvp-day2-14-route-a.local.json'), JSON.stringify({operations},null,2), {flag:'wx'});
console.log('Rota A preparada, desabilitada por padrão.');
