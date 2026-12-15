// Runs the real workflow in a real n8n against a fake Airtable. No network needed.
import http from 'node:http'; import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { spawn, spawnSync } from 'node:child_process';
const dir = '/tmp/t'; mkdirSync(dir, { recursive: true });
const env = { ...process.env, N8N_USER_FOLDER: dir, N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
  N8N_TEMPLATES_ENABLED: 'false', N8N_ENCRYPTION_KEY: 'test-only', N8N_LISTEN_ADDRESS: '127.0.0.1', N8N_PORT: '5678' };
const table = new Map(); let fail = 0, calls = 0;
const airtable = http.createServer((q, r) => { let d = ''; q.on('data', x => d += x); q.on('end', () => {
  calls++;
  if (q.headers.authorization !== 'Bearer test-token') { r.writeHead(401).end('{}'); return; }
  if (fail > 0) { fail--; r.writeHead(503).end('{}'); return; }
  const b = JSON.parse(d); assert.equal(q.method, 'PATCH'); assert.deepEqual(b.performUpsert.fieldsToMergeOn, ['Sale ID']);
  for (const x of b.records) table.set(x.fields['Sale ID'], x.fields);
  r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ records: b.records })); }); });
await new Promise(r => airtable.listen(9000, '127.0.0.1', r));
const wf = readFileSync(new URL('../workflow.json', import.meta.url), 'utf8')
  .replace('YOUR_GUMROAD_SELLER_ID', 'seller-1').replace('https://api.airtable.com/v0/YOUR_BASE_ID/Sales', 'http://127.0.0.1:9000/v0/base/Sales');
writeFileSync(dir + '/w.json', wf);
writeFileSync(dir + '/c.json', JSON.stringify([{ id: 'airtable-token', name: 'Airtable token', type: 'httpHeaderAuth', data: { name: 'Authorization', value: 'Bearer test-token' } }]));
const cli = (...a) => { const r = spawnSync('n8n', a, { env, encoding: 'utf8' }); if (r.status) throw new Error(a[0] + '\n' + r.stdout + r.stderr); };
cli('import:credentials', '--input=' + dir + '/c.json'); cli('import:workflow', '--input=' + dir + '/w.json'); cli('publish:workflow', '--id=gumroadAirtable1');
const n8n = spawn('n8n', ['start'], { env }); let log = ''; n8n.stdout.on('data', x => log += x); n8n.stderr.on('data', x => log += x);
const post = async o => { const r = await fetch('http://127.0.0.1:5678/webhook/gumroad-sale-CHANGE-ME', { method: 'POST', body: new URLSearchParams(o) }); return [r.status, await r.text()]; };
const sale = { seller_id: 'seller-1', sale_id: 'S1', email: ' Ann@Example.com ', product_id: 'P1', product_name: 'Ebook', price: '1999', currency: 'usd', sale_timestamp: '2026-11-17T10:00:00Z' };
let code = 1;
try {
  for (let i = 0; ; i++) { try { const [s] = await post({}); if (s === 400) break; } catch {} if (i > 90) throw new Error('n8n did not start'); await new Promise(r => setTimeout(r, 1000)); }
  const ok = m => console.log('ok  ' + m);
  assert.equal(calls, 0); ok('empty request is rejected and never reaches Airtable');
  assert.equal((await post(sale))[0], 200);
  assert.deepEqual(table.get('S1'), { 'Sale ID': 'S1', Email: 'ann@example.com', 'Product ID': 'P1', Product: 'Ebook', Amount: 19.99, Currency: 'USD', 'Sold At': '2026-11-17T10:00:00.000Z', Refunded: false }); ok('sale arrives with every field correct');
  await post(sale); assert.equal(table.size, 1); ok('same sale twice gives one row');
  await post({ ...sale, refunded: 'true' }); assert.equal(table.get('S1').Refunded, true); assert.equal(table.size, 1); ok('refund updates the row');
  assert.equal((await post({ ...sale, seller_id: 'evil', sale_id: 'S2' }))[0], 400); assert.equal((await post({ ...sale, price: 'abc', sale_id: 'S3' }))[0], 400); assert.equal(table.size, 1); ok('wrong seller and bad price are rejected');
  fail = 2; assert.equal((await post({ ...sale, sale_id: 'S4' }))[0], 200); assert.ok(table.has('S4')); ok('short Airtable outage is retried');
  fail = 3; assert.equal((await post({ ...sale, sale_id: 'S5' }))[0], 502); assert.ok(!table.has('S5')); ok('long outage is reported as 502, never as success');
  code = 0;
} catch (e) { console.error(e, '\n' + log.slice(-2500)); } finally { n8n.kill('SIGTERM'); airtable.close(); setTimeout(() => process.exit(code), 1000); }
