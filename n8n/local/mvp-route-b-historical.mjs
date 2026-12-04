import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const [before, legacy, output] = process.argv.slice(2);
const { workflow } = JSON.parse(await readFile(before, 'utf8'));
const workflow12B = JSON.parse(await readFile(legacy, 'utf8'));
const find = (wf, name) => {
  const node = wf.nodes.find(node => node.name === name);
  if (!node?.credentials) throw new Error(`Missing credential reference for ${name}`);
  return node;
};
const begin = find(workflow, 'Read classified candidates');
const release = find(workflow, 'Release batch lease');
const original = find(workflow12B, 'Download original XLSX from Graph');
const worker = find(workflow12B, 'Validate file with worker 12A.3');
const owner = begin.parameters.jsonBody.match(/p_owner_id:"([0-9a-f-]{36})"/)?.[1];
if (!owner || !workflow.active || workflow.versionId !== workflow.activeVersionId ||
    !workflow.settings || workflow.settings.saveDataSuccessExecution !== 'none' ||
    workflow.settings.saveDataErrorExecution !== 'none' || workflow.settings.saveManualExecutions !== false ||
    workflow.settings.saveExecutionProgress !== false) throw new Error('Unexpected workflow 14 baseline');

const operations = [];
const connect = (source, target, sourceIndex = 0) => operations.push({ type: 'addConnection', source, target, sourceIndex });
const releaseName = 'Liberar lease histórico';
let column = 0;
function add(name, type, parameters, credentials, releaseOnError = false) {
  operations.push({ type: 'addNode', node: {
    id: randomUUID(), name, type: `n8n-nodes-base.${type}`, typeVersion: type === 'code' ? 2 : 4.2,
    position: [240 + 230 * column++, 540], parameters, ...(credentials && { credentials }),
  } });
  if (releaseOnError) {
    operations.push({ type: 'setNodeSettings', nodeName: name, settings: { onError: 'continueErrorOutput' } });
    connect(name, releaseName, 1);
  }
}

const claim = 'Selecionar XLSX histórico admitido';
const target = `$('${claim}').first().json.body`;
const doc = `${target}.document`;
const graphItem = `'https://graph.microsoft.com/v1.0/drives/' + encodeURIComponent(${doc}.external_drive_id) + '/items/' + encodeURIComponent(${doc}.external_file_id)`;
const checkGraph = `if ($json.eTag !== ${doc}.source_etag) throw new Error('historical_source_version_changed');`;
const expression = js => `={{ ${js} }}`;
const jsonResponse = { response: { responseFormat: 'json' } };
const graphMetadata = {
  url: expression(`${graphItem} + '?$select=eTag'`), authentication: original.parameters.authentication,
  nodeCredentialType: original.parameters.nodeCredentialType, options: { timeout: 15000, response: jsonResponse },
};
const workerResponse = 'Extrair métricas históricas comprovadas';

add('Rota B autorizada?', 'code', { jsCode: 'const enabled = false; return enabled ? [{ json: {} }] : [];' });
add(claim, 'httpRequest', {
  ...begin.parameters, url: begin.parameters.url.replace('document_mvp_begin_batch', 'document_mvp_begin_historical'),
  jsonBody: JSON.stringify({ p_owner_id: owner }),
}, begin.credentials);
add('Processar somente se houver lease', 'code', { jsCode: "return $json.body?.status === 'ready' ? [{ json: {} }] : [];" });
add('Consultar ETag no Graph', 'httpRequest', graphMetadata, original.credentials, true);
add('Conferir ETag antes do download', 'code', { jsCode: `${checkGraph}\nreturn [{ json: {} }];` }, undefined, true);
const downloadName = 'Baixar XLSX histórico original';
add(downloadName, 'httpRequest', {
  ...original.parameters, url: expression(`${graphItem} + '/content'`),
  sendHeaders: true, headerParameters: { parameters: [{ name: 'If-Match', value: expression(`${doc}.source_etag`) }] },
  options: { timeout: 30000, response: { response: { responseFormat: 'file' } } },
}, original.credentials, true);
add('Reconsultar ETag no Graph', 'httpRequest', graphMetadata, original.credentials, true);
add('Conferir ETag e arquivo recebido', 'code', { jsCode: `${checkGraph}
const binary = $('${downloadName}').first().binary;
if (!binary?.data) throw new Error('historical_xlsx_missing_binary');
return [{ json: {}, binary }];` }, undefined, true);
const workerHeaders = {
  'Mapping-Id': `${doc}.parser_profile`,
  'Mapping-Version': "'historical-review-v1'",
  'Company-Id': `${doc}.company_id`,
  'Company-Name': `${doc}.company_name`,
  'Document-Id': `${doc}.id`,
  'Document-Name': `${doc}.file_name`,
  'Document-Etag': `${doc}.source_etag`,
  'External-File-Id': `${doc}.external_file_id`,
  'Period-Month': `${doc}.period.slice(0,7)`,
};
add(workerResponse, 'httpRequest', {
  ...worker.parameters,
  headerParameters: { parameters: [worker.parameters.headerParameters.parameters[0],
    ...Object.entries(workerHeaders).map(([name, js]) => ({ name: `X-Financial-${name}`, value: expression(`encodeURIComponent(${js})`) }))] },
  options: { timeout: 45000, response: jsonResponse },
}, worker.credentials, true);
add('Persistir evidência histórica para revisão', 'httpRequest', {
  ...begin.parameters, url: begin.parameters.url.replace('document_mvp_begin_batch', 'document_mvp_complete_historical'),
  jsonBody: expression(`{ p_owner_id: '${owner}', p_token: ${target}.token, p_document_id: ${doc}.id,
    p_source_etag: ${doc}.source_etag, p_execution_id: String($execution.id), p_result: $json }`),
}, begin.credentials, true);
add(releaseName, 'httpRequest', {
  ...release.parameters, jsonBody: expression(`{ p_owner_id: '${owner}', p_token: ${target}.token }`),
}, release.credentials);

const nodes = operations.filter(operation => operation.type === 'addNode').map(operation => operation.node.name);
for (let i = 1; i < nodes.length; i++) connect(nodes[i - 1], nodes[i]);
connect('Every 5 minutes', nodes[0]);
connect('Manual pilot', nodes[0]);
operations.push({ type: 'addNodeGroup', name: 'Rota B · histórico em revisão', nodeNames: nodes,
  description: 'Valida um XLSX original por ciclo e registra evidência com lease e ETag.' });
// Connections can reference nodes only after they have been added.
operations.sort((a, b) => (a.type !== 'addNode') - (b.type !== 'addNode'));
await writeFile(output, JSON.stringify({ operations }, null, 2), { flag: 'wx' });
