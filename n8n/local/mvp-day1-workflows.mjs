import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Generate private drafts for updates in place. The source snapshot contains instance IDs.
const directory = process.argv[2];
if (!directory) throw new Error('Pass the private backup directory');
const sources = JSON.parse(await readFile(join(directory, 'mvp-sources.local.json'), 'utf8'));
const found = (workflow, name) => {
  const node = workflow.nodes.find(item => item.name === name);
  if (!node) throw new Error(`Missing node: ${name}`);
  return node;
};
const node = (name, type, typeVersion, position, parameters = {}, extra = {}) =>
  ({ id: randomUUID(), name, type: `n8n-nodes-base.${type}`, typeVersion, position, parameters, ...extra });
const link = (target, index = 0) => ({ node: target, type: 'main', index });
const edges = (...targets) => ({ main: targets.map(output => output.map(target => link(target))) });
const child = () => node('MVP intake input', 'executeWorkflowTrigger', 1.1, [-300, 450], { inputSource: 'passthrough' });
const uuid = '/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i';
const retainNone = { saveDataErrorExecution: 'none', saveDataSuccessExecution: 'none',
  saveManualExecutions: false, saveExecutionProgress: false };
const privateOutput = async (workflow, label) => {
  for (const item of workflow.nodes) {
    if (item.parameters.jsCode) new (Object.getPrototypeOf(async function () {}).constructor)(item.parameters.jsCode);
  }
  await writeFile(join(directory, `mvp-${label}.local.json`), JSON.stringify(workflow, null, 2), { flag: 'wx' });
};

const originalClaim = found(sources.spreadsheet, 'Claim next content');
const owner = JSON.parse(originalClaim.parameters.jsonBody).p_owner_id;
const base = new URL(originalClaim.parameters.url).origin;
if (!new RegExp(uuid.slice(1, -2), 'i').test(owner) || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(base))
  throw new Error('Invalid private environment');

for (const route of ['pdf', 'spreadsheet', 'ocr']) {
  const workflow = sources[route];
  const claim = found(workflow, route === 'pdf' ? 'Claim next PDF' : 'Claim next content');
  const settings = JSON.parse(claim.parameters.jsonBody);
  if (settings.p_owner_id !== owner) throw new Error('Child owner mismatch');
  workflow.nodes.push(child(), node('Validate MVP target', 'code', 2, [-70, 450], {
    jsCode: `const items = $input.all();
const x = items[0]?.json;
if (items.length !== 1 || x?.route !== ${JSON.stringify(route)} || !${uuid}.test(x.document_id)
    || typeof x.source_etag !== 'string' || !x.source_etag || x.source_etag.length > 512
    || /[\\u0000-\\u001f\\u007f]/.test(x.source_etag)) throw new Error('Invalid MVP target');
return [{json:{document_id:x.document_id,source_etag:x.source_etag,mvpTarget:true}}];`,
  }));
  workflow.connections['MVP intake input'] = edges(['Validate MVP target']);
  workflow.connections['Validate MVP target'] = edges([claim.name]);
  const legacyUrl = claim.parameters.url;
  claim.parameters.url = `={{ ${JSON.stringify(legacyUrl)} + ($json.mvpTarget === true ? '_mvp' : '') }}`;
  claim.parameters.jsonBody = `={{ $json.mvpTarget === true ? {...${JSON.stringify(settings)},p_document_id:$json.document_id,p_etag:$json.source_etag} : ${JSON.stringify(settings)} }}`;
  workflow.settings = { ...workflow.settings, ...retainNone, callerPolicy: 'workflowsFromSameOwner' };
  await privateOutput(workflow, route);
}

const finance = sources.financial;
const inventory = found(finance, 'Define approved batch inventory');
if (!inventory.parameters.jsCode.includes('const batchExecutionApproved = false;')
    || !inventory.parameters.jsCode.includes('return [{ json: { batchExecutionApproved, targets } }];'))
  throw new Error('12B inventory changed');
inventory.parameters.jsCode = inventory.parameters.jsCode.replace(
  'return [{ json: { batchExecutionApproved, targets } }];',
  `const mvpDispatchApproved = false;
const x = $input.first()?.json;
const selection = x?.mvpTarget === true ? targets.filter(t => t.documentId === x.document_id)
  .map(t => ({ ...t, expectedEtag: x.source_etag })) : targets;
return [{ json: { batchExecutionApproved: (x?.mvpTarget === true ? mvpDispatchApproved : batchExecutionApproved)
  && selection.length > 0, targets: selection } }];`);
const check = found(finance, 'Prepare independent batch items');
if (!check.parameters.jsCode.includes('&& etag.length >= 1')) throw new Error('12B catalog check changed');
check.parameters.jsCode = check.parameters.jsCode.replace('&& etag.length >= 1',
  "&& (target.expectedEtag === undefined || etag === target.expectedEtag)\n    && etag.length >= 1");
finance.nodes.push(child(), node('Validate MVP target', 'code', 2, [-70, 450], {
  jsCode: `const items = $input.all();
const x = items[0]?.json;
if (items.length !== 1 || x?.route !== 'financial' || !${uuid}.test(x.document_id)
    || typeof x.source_etag !== 'string' || !x.source_etag || x.source_etag.length > 512)
  throw new Error('Invalid MVP financial target');
return [{json:{...x,mvpTarget:true}}];`,
}));
finance.connections['MVP intake input'] = edges(['Validate MVP target']);
finance.connections['Validate MVP target'] = edges([inventory.name]);
finance.settings = { ...finance.settings, ...retainNone, callerPolicy: 'workflowsFromSameOwner' };
await privateOutput(finance, 'financial');

const destinations = Object.fromEntries(Object.entries(sources).map(([route, workflow]) => [route, workflow.id]));
const rpc = {
  authentication: originalClaim.parameters.authentication,
  genericAuthType: originalClaim.parameters.genericAuthType,
  method: 'POST', sendBody: true, specifyBody: 'json',
};
const reader = node('Read classified candidates', 'httpRequest', 4.2, [460, 0], {
  ...rpc, url: `${base}/rest/v1/rpc/document_mvp_begin_batch`,
  jsonBody: `={{ {p_owner_id:${JSON.stringify(owner)},p_routes:$json.routes} }}`,
  options: { timeout: 10000, response: { response: { fullResponse: true, responseFormat: 'json' } } },
}, { credentials: originalClaim.credentials });
const workflow14 = {
  name: '14 - MVP intake por unidade e prioridade', active: false,
  settings: { executionOrder: 'v1', executionTimeout: 3300, ...retainNone },
  nodes: [
    node('Manual pilot', 'manualTrigger', 1, [0, 0]),
    node('Every 5 minutes', 'scheduleTrigger', 1.2, [0, 180],
      { rule: { interval: [{ field: 'minutes', minutesInterval: 5 }] } }),
    node('Select authorized queues', 'code', 2, [240, 0], { jsCode: `const routes = [];
// Enable a route only after its production pilot passes.
return routes.length ? [{json:{routes}}] : [];` }),
    reader,
    node('Select eligible routes', 'code', 2, [680, 0], { jsCode: `const response = $input.first().json;
if (response.statusCode !== 200 || !response.body) throw new Error('Catalog response invalid');
if (['empty','busy'].includes(response.body.status)) return [];
if (response.body.status !== 'ready' || !Array.isArray(response.body.items) || !${uuid}.test(response.body.token))
  throw new Error('Batch lease invalid');
const workflows = ${JSON.stringify(destinations)};
const routes = $('Select authorized queues').first().json.routes;
const rows = response.body.items.slice(0, 10);
let ocr = 0;
const batch = [];
for (const row of rows) {
  if (!Object.hasOwn(workflows,row.route) || !routes.includes(row.route)
      || !${uuid}.test(row.id) || typeof row.source_etag !== 'string' || !row.source_etag) continue;
  if (row.route === 'ocr' && ++ocr > 2) continue;
  batch.push({json:{document_id:row.id,source_etag:row.source_etag,route:row.route,workflow_id:workflows[row.route]}});
}
return batch;` }),
    node('Loop candidates', 'splitInBatches', 3, [720, 0], { batchSize: 1, options: {} }),
    node('Run existing workflow', 'executeWorkflow', 1.2, [950, 100], {
      source: 'database', workflowId: { __rl: true, mode: 'id', value: '={{ $json.workflow_id }}' },
      mode: 'once', options: { waitForSubWorkflow: true },
    }, { onError: 'continueRegularOutput', alwaysOutputData: true }),
    node('Keep safe outcome', 'code', 2, [1170, 100], { jsCode: `const rows = $input.all().map(item=>item.json);
const status = rows.find(r=>r.success===true && ['extracted','needs_ocr','stale'].includes(r.status))?.status
  ?? (rows.some(r=>r.status==='batch_completed' && r.pendingReview===1) ? 'pending_review' : 'check_queue');
return [{json:{status}}];` }),
    node('Release batch lease', 'httpRequest', 4.2, [950, -120], {
      ...rpc, url: `${base}/rest/v1/rpc/document_mvp_finish_batch`,
      jsonBody: `={{ {p_owner_id:${JSON.stringify(owner)},p_token:$('Read classified candidates').first().json.body.token} }}`,
      options: { timeout: 10000 },
    }, { credentials: originalClaim.credentials, executeOnce: true }),
  ],
  connections: {
    'Manual pilot': edges(['Select authorized queues']),
    'Every 5 minutes': edges(['Select authorized queues']),
    'Select authorized queues': edges(['Read classified candidates']),
    'Read classified candidates': edges(['Select eligible routes']),
    'Select eligible routes': edges(['Loop candidates']),
    'Loop candidates': edges(['Release batch lease'], ['Run existing workflow']),
    'Run existing workflow': edges(['Keep safe outcome']),
    'Keep safe outcome': edges(['Loop candidates']),
  },
};
await privateOutput(workflow14, '14');
console.log('Generated five private update drafts.');
