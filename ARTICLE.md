# Your n8n workflow says "success". Did it actually save anything?

A green execution in n8n means that no node threw an error. It does not mean that your data arrived. These are the checks I now build into every workflow that moves business data.

## 1. Use the sender's ID as the key
Webhooks get repeated. If your workflow creates a new row for each call, every repeat is a duplicate. Airtable can update or insert in one request through `performUpsert` with `fieldsToMergeOn`. Databases have unique constraints for this. Either way, calling twice must give one row.

## 2. Reject bad input before the first write
Check required fields, types and the sender before anything is saved, and answer 400 with the reason. An empty price that silently turns into 0 is worse than an error.

## 3. Retry short outages, report long ones
Turn on "Retry on Fail" for the node that writes. Then connect its error output and answer with 502. Only the success path may answer 200. Otherwise the sender believes the data is safe and never tries again.

## 4. Test the failure, not only the happy path
Put a fake API in front of the real workflow and let it fail twice, then three times. With three attempts, the first case must be saved and the second must be reported. My demo workflow does this in a real n8n instance without any network access: https://github.com/flow-84/demo-gumroad-airtable

## 5. Watch what is underneath
Executions can hang in "running", and the database keeps growing until the disk is full. The public API has no endpoint for database size. I wrote n8n-guard, a free read-only tool, for exactly these checks: https://www.npmjs.com/package/n8n-guard

Before you trust a workflow, ask one question: if saving fails tonight, who finds out?

Written with AI assistance. The demo and its tests are in this repository.
