import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

const [workflowFile, mode, output, after] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
if (!workflowFile || !output || !['spreadsheet', 'ocr'].includes(mode) || (after && !uuid.test(after))) {
  throw new Error('Informe o backup privado do workflow 14, o formato, a saída em .local e, opcionalmente, o último ID.');
}
const out = relative(resolve('.local'), resolve(output));
if (!out || out.startsWith('..') || isAbsolute(out)) throw new Error('A saída deve ficar em .local.');
const { workflow } = JSON.parse(await readFile(workflowFile, 'utf8'));
const rpc = workflow.nodes.find(node => node.name === 'Extrair famílias documentais P1/P2');
const owner = rpc?.parameters.jsonBody.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0];
const rpcUrl = new URL(rpc?.parameters.url);
if (!owner || rpcUrl.protocol !== 'https:' || !rpcUrl.pathname.startsWith('/rest/v1/rpc/') ||
    !rpc.credentials?.httpCustomAuth?.id) throw new Error('Conexão existente do workflow 14 não encontrada.');

const root = new URL('/rest/v1/', rpcUrl).href;
const extent = 'owner_id=eq.' + owner + '&provider=eq.onedrive&is_deleted=eq.false&processing_status=eq.pending' +
  '&file_size=gte.1&file_size=lte.8388608&external_drive_id=not.is.null&external_file_id=not.is.null&source_etag=not.is.null' +
  '&or=(source_path.eq./drive/root:/Deskboard%20KPIs,source_path.like./drive/root:/Deskboard%20KPIs/*)';
const format = mode === 'ocr' ? '&file_name=ilike.*.pdf&metadata-%3Etext_ingestion-%3E%3Estatus=eq.needs_ocr'
  : '&and=(or(file_name.ilike.*.xlsx,file_name.ilike.*.xls,file_name.ilike.*.csv))';
const http = (name, url) => ({ name, type:'n8n-nodes-base.httpRequest', typeVersion:4.2,
  credentials:{httpCustomAuth:rpc.credentials.httpCustomAuth}, parameters:{
    url, authentication:'genericCredentialType', genericAuthType:'httpCustomAuth', options:{
      timeout:25000, response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}},
    },
  },
});
const code = (name, jsCode) => ({name,type:'n8n-nodes-base.code',typeVersion:2,parameters:{jsCode}});
const base = 'Consultar versões candidatas na tabela documents';
const exact = 'Consultar classificação e fila por IDs';
const lookup = root + 'document_mvp_catalog?select=id,route,priority,queue_issue,claimable,unit_bound' +
  '&owner_id=eq.' + owner + '&id=in.(';
const nodes = [
  {name:'Start',type:'n8n-nodes-base.manualTrigger',typeVersion:1,parameters:{}},
  http(base,root+'documents?select=id&order=id.asc&limit=40&'+extent+format+(after?'&id=gt.'+after:'')),
  code('Limitar a consulta ao recorte', 'const q=$json; const ids=Array.isArray(q.body)?q.body.map(x=>x.id):[];' +
    'if(ids.some(id=>!/^[0-9a-f-]{36}$/i.test(id))) throw new Error("invalid_catalog_ids");' +
    'return [{json:{ids,requestId:q.headers?.["sb-request-id"],status:q.statusCode}}];'),
  http(exact,'={{ '+JSON.stringify(lookup)+' + ($json.ids.length ? $json.ids.join(",") : "00000000-0000-0000-0000-000000000000") + ")" }}'),
  code('Resumir elegibilidade', 'const base=$("Limitar a consulta ao recorte").first().json; const q=$json;' +
    'const rows=Array.isArray(q.body)?q.body:[]; const counts={};' +
    'for(const item of rows){const key=[item.route,item.queue_issue??"",item.claimable,item.unit_bound].join("|");counts[key]=(counts[key]??0)+1;}' +
    'return [{json:{fiscalProbe:"summary",status:{documents:base.status,catalog:q.statusCode},' +
    'requestId:{documents:base.requestId,catalog:q.headers?.["sb-request-id"]},errorCode:q.body?.code,' +
    'checked:base.ids.length,counts,eligible:rows.filter(r=>r.unit_bound&&r.claimable&&r.route==='+JSON.stringify(mode)+').length,' +
    'next:base.ids.length===40?base.ids.at(-1):null}}];'),
].map((node,index)=>({...node,id:randomUUID(),position:[index*220,0]}));
const connections = Object.fromEntries(nodes.slice(0,-1).map((node,index)=>[node.name,{
  main:[[{node:nodes[index+1].name,type:'main',index:0}]],
}]));
await mkdir(resolve('.local'),{recursive:true});
await writeFile(output,JSON.stringify({name:'FABIO · elegibilidade 13C ('+mode+')',active:false,nodes,connections,
  settings:{executionOrder:'v1',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,
    saveExecutionProgress:false,executionTimeout:90}},null,2),{flag:'wx'});
