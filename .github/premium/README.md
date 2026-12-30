# Presence billing

The production Worker runs one named SQLite Durable Object. Keep the Worker name, object name and class migration stable. A new namespace would lose the ledger and its replay protection. Use a separate account and independent database for development. Never test using production funds.

Run from the repository root with Node 24, Python and the existing publishing environment. Cloudflare must allow Workers deployment, SQLite Durable Objects and workers.dev for the target account. Wrangler uses its local sign-in or a scoped CLOUDFLARE_API_TOKEN. On accounts with multiple tenants, also set CLOUDFLARE_ACCOUNT_ID. The deployment needs no wallet credentials.

    npm ci --prefix .github/premium
    node --test .github/test-premium.mjs .github/premium/test/*.test.mjs
    npm run deploy --prefix .github/premium
    python .github/site_services.py restore
    python .github/premium/enable.py https://presence-premium.YOUR-SUBDOMAIN.workers.dev
    python scripts/validate_site.py

Use the exact HTTPS URL from Wrangler in place of the example URL. Restore requires PUBLISHING_KEY. Review and publish the generated configuration and HTML changes together. The activation script checks the Worker identity, allowed origin and unauthenticated session rejection before updating the website. Leaving the origin null disables new orders. Do not remove the Worker when pausing checkout, since existing invoices still require monitoring.

## Account and payment lifecycle

* Passkey registration requires user verification. Readers should sync their passkey before paying. An existing email session can be exchanged for a separate reader session only after Supabase verifies the user. Never infer ownership from a typed email or a public transaction hash.
* A session lasts 30 days. The Worker stores the token digest. Signing out deletes it. Membership is checked on each page. The static reading tools are local conveniences. Any future private data must be checked inside the Worker using the authenticated reader ID and active subscription.
* Orders reserve an amount for 30 minutes. Extra confirmation time is 15 minutes on Base and Solana and 120 minutes on Bitcoin. After the deadline, late or incorrect transfers require manual support. Never manually credit a public receipt without proof of account ownership.
* The database atomically persists the network and transaction identifier, unique invoice and subscription expiry. Recheck a transfer with the same account and order. The server never uses the reader-supplied amount, dates or owner. Workers alarms continue after a tab closes.
* Browser-only passes from the old version contain no server-verifiable account binding. Preserve receipts and review these cases separately. Do not import local storage as proof of payment.
