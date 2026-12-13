import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const [routeAFile, spreadsheetFile, output] = process.argv.slice(2);
const { workflow } = JSON.parse(await readFile(routeAFile, 'utf8'));
const { workflow: spreadsheet } = JSON.parse(await readFile(spreadsheetFile, 'utf8'));
const node = (source, name) => {
  const existing = source.nodes.find(item => item.name === name);
  if (!existing?.credentials) throw new Error('Missing existing node: ' + name);
  return existing;
};
const families = node(workflow, 'Extrair famílias documentais P1/P2');
const release = node(workflow, 'Release batch lease');
const graph = node(workflow, 'Consultar ETag no Graph');
const download = node(workflow, 'Baixar XLSX histórico original');
const worker = node(spreadsheet, 'Extract document content');
const owner = families.parameters.jsonBody.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0];
if (!owner || !workflow.active || workflow.activeVersionId !== workflow.versionId ||
    workflow.settings.saveDataSuccessExecution !== 'none' || workflow.settings.saveDataErrorExecution !== 'none' ||
    workflow.settings.saveManualExecutions !== false) throw new Error('Unexpected workflow baseline');

const claim = 'Selecionar PDF fiscal por coordenadas';
const inspect = 'Confirmar ETag fiscal antes';
const read = 'Baixar PDF fiscal original';
const recheck = 'Confirmar ETag fiscal depois';
const verify = 'Validar binário PDF fiscal';
const extract = 'Extrair resumo fiscal por coordenadas';
const complete = 'Persistir evidência fiscal por coordenadas';
const finish = 'Liberar lease PDF fiscal';
const target = "$('" + claim + "').first().json.body ?? $('" + claim + "').first().json";
const graphItem = "'https://graph.microsoft.com/v1.0/drives/' + encodeURIComponent(t.drive_id) + '/items/' + encodeURIComponent(t.item_id)";
const expression = js => '={{ ' + js + ' }}';
const withTarget = js => expression('(() => { const t = ' + target + '; return ' + js + '; })()');
const rpc = (name, jsonBody) => ({
  ...families.parameters, url: families.parameters.url.replace(/document_mvp_process_families$/, name), jsonBody,
});
const operations = [];
const add = (name, type, parameters, credentials, onError) => operations.push({
  type: 'addNode', node: { id: randomUUID(), name, type: 'n8n-nodes-base.' + type,
    typeVersion: type === 'code' ? 2 : 4.2, position: [200 + operations.length * 210, 1100],
    parameters, ...(credentials && { credentials }) },
});
const connect = (source,target,sourceIndex=0) => operations.push({ type:'addConnection',source,target,sourceIndex });
const guarded = 'continueErrorOutput';
const metadata = { ...graph.parameters, url: withTarget(graphItem + " + '?$select=id,eTag,size,file'") };
const eTagCheck = 'const t = ' + target + '; if ($json.id !== t.item_id || $json.eTag !== t.source_etag || $json.size !== t.file_size || $json.file?.mimeType !== "application/pdf") throw new Error("tax_pdf_source_changed");';

add(claim,'httpRequest',rpc('document_mvp_begin_tax_layout',JSON.stringify({p_owner_id:owner})),families.credentials);
add('Verificar lease PDF fiscal','code',{jsCode:"const t = $json.body ?? $json; return t.status === 'claimed' ? [{json:{}}] : [];"});
add(inspect,'httpRequest',metadata,graph.credentials,guarded);
add('Validar ETag antes do PDF','code',{jsCode:eTagCheck + '\nreturn [{json:{}}];'},undefined,guarded);
add(read,'httpRequest',{...download.parameters,url:withTarget(graphItem + " + '/content'"),
  headerParameters:{parameters:[{name:'If-Match',value:withTarget('t.source_etag')}]},
  options:{timeout:30000,response:{response:{responseFormat:'file'}}}},download.credentials,guarded);
add('Validar tamanho e assinatura fiscal','code',{jsCode:'const t = ' + target + '; const data = await this.helpers.getBinaryDataBuffer(0,"data"); if (data.length !== t.file_size || data.subarray(0,5).toString() !== "%PDF-") throw new Error("tax_pdf_binary_mismatch"); return [{json:{}}];'},undefined,guarded);
add(recheck,'httpRequest',metadata,graph.credentials,guarded);
add(verify,'code',{jsCode:eTagCheck + '\nconst item = $("' + read + '").first(); return [{json:{},binary:item.binary}];'},undefined,guarded);
const workerOrigin = worker.parameters.url.match(/http:\/\/document-content-worker:8788(?=\/extract\/)/)?.[0];
if (!workerOrigin) throw new Error('Unexpected private document worker URL');
add(extract,'httpRequest',{...worker.parameters,url:workerOrigin+'/extract/tax-layout'},worker.credentials,guarded);
add(complete,'httpRequest',rpc('document_mvp_complete_tax_layout',withTarget('{ p_owner_id: "'+owner+'", p_token:t.token, p_document_id:t.document_id, p_source_etag:t.source_etag, p_payload:$json.body ?? $json }')),families.credentials,guarded);
add(finish,'httpRequest',{...release.parameters,jsonBody:withTarget('{p_owner_id:"'+owner+'",p_token:t.token}')},release.credentials);
const added = operations.map(operation => operation.node.name);
for (const name of added.slice(2,-1)) operations.push({type:'setNodeSettings',nodeName:name,settings:{onError:guarded}});
const entry = [families.name,...added];
for(let index=1;index<entry.length-1;index++) connect(entry[index-1],entry[index]);
for (const name of added.slice(2,-1)) connect(name,finish,1);
operations.push({type:'addNodeGroup',name:'Rota A · PDF fiscal por coordenadas',nodeNames:added,
  description:'Recupera uma declaração fiscal com falha de associação, conferindo o OneDrive e o lease.'});
await writeFile(output, JSON.stringify({workflowId:workflow.id,operations},null,2), { flag:'wx' });
