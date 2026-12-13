import { readFile, writeFile } from 'node:fs/promises';

const [workflowFile, targetFile, outputFile] = process.argv.slice(2);
if (!workflowFile || !targetFile || !outputFile) {
  throw new Error('Informe o backup privado do workflow, o alvo conferido e o arquivo de operações.');
}
const workflow = JSON.parse(await readFile(workflowFile, 'utf8'));
const target = JSON.parse(await readFile(targetFile, 'utf8'));
const workflows = { spreadsheet: 'HmrM7ehsuuUW6ia8', ocr: 'HdQgpPc4fANBr4JR' };
const folder = '/drive/root:/deskboard kpis/kawana/amostras 13c';
const path = String(target.source_path ?? '').normalize('NFC').toLowerCase().replace(/\/$/, '');
const name = String(target.file_name ?? '').normalize('NFC').toLowerCase();
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
if (workflow.active !== false || !Object.hasOwn(workflows, target.mode) || workflows[target.mode] !== workflow.id ||
    (path !== folder && path !== `${folder}/${name}`) || !uuid.test(target.document_id) ||
    target.claimable !== true || target.same_content_exists !== false ||
    typeof target.source_etag !== 'string' || !target.source_etag || target.source_etag.length > 512 ||
    /[\u0000-\u001f\u007f]/.test(target.source_etag) ||
    !Number.isInteger(target.file_size) || target.file_size < 1 || target.file_size > 8388608 ||
    name !== (target.mode === 'ocr' ? 'extrato digitalizado amostra 13c.pdf' : 'extrato amostra 13c.xlsx')) {
  throw new Error('Alvo fora do piloto ou elegibilidade e duplicidade ainda não conferidas.');
}
const claim = workflow.nodes.find(node => node.name === 'Claim next content');
const schedules = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.scheduleTrigger');
const url = new URL(claim?.parameters.url);
const body = JSON.parse(claim.parameters.jsonBody);
if (url.pathname !== '/rest/v1/rpc/document_content_claim' || body.p_mode !== target.mode ||
    body.p_owner_id !== target.owner_id || !uuid.test(body.p_owner_id) || schedules.length !== 1) {
  throw new Error('O workflow existente não corresponde ao contrato do piloto.');
}
url.pathname += '_mvp';
const operations = [
  { type: 'setNodeDisabled', nodeName: schedules[0].name, disabled: true },
  { type: 'updateNodeParameters', nodeName: claim.name, parameters: {
    url: url.toString(),
    jsonBody: JSON.stringify({ ...body, p_document_id: target.document_id, p_etag: target.source_etag }),
  } },
];
await writeFile(outputFile, JSON.stringify({ workflowId: workflow.id, operations }, null, 2), { flag: 'wx' });
