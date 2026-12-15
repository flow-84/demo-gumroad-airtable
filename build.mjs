// Single source for the workflow; writes workflow.json
import { writeFileSync } from 'node:fs';
const validate = `
const cfg = $('Settings').first().json;
const b = $('Gumroad Ping').first().json.body ?? {};
const errors = [];
if (String(b.seller_id ?? '') !== cfg.sellerId) errors.push('unknown seller');
for (const k of ['sale_id', 'email', 'product_id', 'sale_timestamp']) if (!b[k]) errors.push('missing ' + k);
const cents = Number(b.price);
if (b.price === undefined || b.price === '' || !Number.isInteger(cents) || cents < 0) errors.push('bad price');
const when = new Date(b.sale_timestamp ?? NaN);
if (b.sale_timestamp && Number.isNaN(when.getTime())) errors.push('bad sale_timestamp');
if (errors.length) return [{ json: { ok: false, errors } }];
return [{ json: { ok: true, record: {
  performUpsert: { fieldsToMergeOn: ['Sale ID'] }, typecast: true,
  records: [{ fields: {
    'Sale ID': String(b.sale_id), 'Email': String(b.email).trim().toLowerCase(),
    'Product ID': String(b.product_id), 'Product': String(b.product_name ?? ''),
    'Amount': cents / 100, 'Currency': String(b.currency ?? 'usd').toUpperCase(),
    'Sold At': when.toISOString(), 'Refunded': String(b.refunded) === 'true' } }] } } }];`.trim();
const POS = { 'Gumroad Ping': [0, 300], Settings: [220, 300], Validate: [440, 300], 'Valid?': [660, 300],
  'Upsert in Airtable': [900, 200], Saved: [1140, 100], 'Not saved': [1140, 280], Rejected: [900, 460] };
let n = 0;
const node = (name, type, v, parameters, extra = {}) =>
  ({ id: 'n' + ++n, name, type: 'n8n-nodes-base.' + type, typeVersion: v, position: POS[name], parameters, ...extra });
const reply = (name, code, body) => node(name, 'respondToWebhook', 1.4,
  { respondWith: 'json', responseBody: body, options: { responseCode: code } });
const str = (name, value) => ({ id: name, name, value, type: 'string' });
const nodes = [
  node('Gumroad Ping', 'webhook', 2, { httpMethod: 'POST', path: 'gumroad-sale-CHANGE-ME', responseMode: 'responseNode', options: {} }, { webhookId: 'gumroad-sale' }),
  node('Settings', 'set', 3.4, { assignments: { assignments: [
    str('sellerId', 'YOUR_GUMROAD_SELLER_ID'),
    str('airtableUrl', 'https://api.airtable.com/v0/YOUR_BASE_ID/Sales')] }, options: {} }),
  node('Validate', 'code', 2, { jsCode: validate }),
  node('Valid?', 'if', 2.2, { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    conditions: [{ id: 'c', leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' }, options: {} }),
  node('Upsert in Airtable', 'httpRequest', 4.2, { method: 'PATCH', url: "={{ $('Settings').first().json.airtableUrl }}",
    authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendBody: true, specifyBody: 'json',
    jsonBody: '={{ JSON.stringify($json.record) }}', options: { timeout: 10000 } },
    { retryOnFail: true, maxTries: 3, waitBetweenTries: 1000, onError: 'continueErrorOutput',
      credentials: { httpHeaderAuth: { id: 'airtable-token', name: 'Airtable token' } } }),
  reply('Saved', 200, '={{ { "status": "saved" } }}'),
  reply('Not saved', 502, '={{ { "status": "not saved, please retry" } }}'),
  reply('Rejected', 400, '={{ { "status": "rejected", "errors": $json.errors } }}'),
];
const note = (name, position, width, height, color, content) => nodes.push(
  { id: 'n' + ++n, name, type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position, parameters: { width, height, color, content } });
note('Note: overview', [-560, 20], 500, 560, 1, `## Save every Gumroad sale in Airtable exactly once

### How it works
Gumroad calls the webhook for each sale or refund. The workflow checks the data, then creates or updates one row per Sale ID. Short Airtable outages are retried. If saving still fails, the answer is 502, so a failure is never shown as success.

### Setup
1. Create an Airtable table \`Sales\`: Sale ID, Email, Product ID, Product, Currency (text), Amount (number), Sold At (date with time), Refunded (checkbox)
2. Create a Header Auth credential: name \`Authorization\`, value \`Bearer <Airtable token>\`
3. Fill in **Settings** and change the webhook path to a long random string
4. Activate and paste the production URL into Gumroad's Ping setting

### Limits
Amounts are divided by 100, so currencies without cents need a change in **Validate**. Past sales are not imported.`);
note('Note: check', [180, 20], 620, 250, 7, `## 1. Check first
Put your seller ID and Airtable URL in **Settings**. Unknown sellers, missing fields and bad prices are rejected before anything is saved.`);
note('Note: save', [840, -100], 520, 180, 7, `## 2. Save once, report honestly
The Sale ID is the key, so repeated calls never create duplicates. Three attempts, then 502.`);
const to = (...names) => names.map(x => [{ node: x, type: 'main', index: 0 }]);
const connections = {
  'Gumroad Ping': { main: to('Settings') }, Settings: { main: to('Validate') }, Validate: { main: to('Valid?') },
  'Valid?': { main: to('Upsert in Airtable', 'Rejected') }, 'Upsert in Airtable': { main: to('Saved', 'Not saved') },
};
writeFileSync(new URL('workflow.json', import.meta.url), JSON.stringify(
  { id: 'gumroadAirtable1', name: 'Gumroad sales to Airtable', nodes, connections, settings: { executionOrder: 'v1' }, active: false }, null, 2) + '\n');
