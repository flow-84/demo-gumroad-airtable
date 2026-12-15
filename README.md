# Gumroad sales to Airtable (n8n)

Demo project, not client work. Built with AI coding agents.

Every Gumroad sale lands in Airtable exactly once, and a failure is never reported as success.

- Upsert by Sale ID: repeated pings do not create duplicates, refunds update the row
- Checks seller ID and required fields before writing
- Retries short Airtable outages, answers 502 when saving really failed

## Set up
1. Import `workflow.json` into n8n.
2. Create a Header Auth credential: name `Authorization`, value `Bearer <your Airtable token>`. Select it in "Upsert in Airtable".
3. Fill in both values in "Settings" and replace `CHANGE-ME` in the webhook path with a long random string.
4. Airtable table `Sales`: Sale ID, Email, Product ID, Product, Currency (text), Amount (number), Sold At (date with time), Refunded (checkbox).
5. Activate the workflow and paste its production URL into Gumroad's Ping setting.

## Test
`node test/e2e.mjs` inside an n8n 2.x container starts a real n8n against a fake Airtable and runs 7 checks.
It has not been run against a live Airtable or Gumroad account.

Background: [Your n8n workflow says "success". Did it actually save anything?](ARTICLE.md)
