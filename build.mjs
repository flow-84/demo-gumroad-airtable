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
let n = 0;
const node = (name, type, v, parameters, extra = {}) =>
  ({ id: 'n' + ++n, name, type: 'n8n-nodes-base.' + type, typeVersion: v, position: [n * 220, 300], parameters, ...extra });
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
const to = (...names) => names.map(x => [{ node: x, type: 'main', index: 0 }]);
const connections = {
  'Gumroad Ping': { main: to('Settings') }, Settings: { main: to('Validate') }, Validate: { main: to('Valid?') },
  'Valid?': { main: to('Upsert in Airtable', 'Rejected') }, 'Upsert in Airtable': { main: to('Saved', 'Not saved') },
};
writeFileSync(new URL('workflow.json', import.meta.url), JSON.stringify(
  { id: 'gumroadAirtable1', name: 'Gumroad sales to Airtable', nodes, connections, settings: { executionOrder: 'v1' }, active: false }, null, 2) + '\n');
