# Presence Premium

A reader buys 30 days for 12 USDC or 365 days for 120 USDC on Base mainnet. Each transfer includes an account reference in its calldata. A direct transfer from an exchange or wallet cannot activate a membership. Use an injected browser wallet that sends a direct token transfer and returns a transaction hash. Smart account batch calls and relayers are unsupported.

## Activation

1. Deploy the premium Edge Function to the same Supabase project as the reader account. Run `supabase functions deploy premium --project-ref <project-ref> --no-verify-jwt` from the repository root. The function authenticates the bearer token against Supabase Auth and requires a confirmed email. Leave the service role key in the server environment.
2. Set `BASE_USDC_RECEIVER` in the Edge Function secrets to the verified receiving address. No signing key is needed. Use a reliable Base mainnet endpoint in `BASE_RPC_URL` for production. The default public RPC is rate limited.
3. Before launch, check an authenticated status call and simulate both transfer payloads against the Base USDC contract. Verify the destination, amount and signing prompt on a supported wallet. Confirm the editor controls the receiving address. Run `node --test supabase/functions/premium/test.mjs` with Node 24.
4. Only after the function and wallet are ready, set `enabled` in `assets/data/premium.json` to true. To pause new transfers while preserving existing access, disable the Pay action in the frontend and keep receipt confirmation enabled until pending transfers clear.

The server checks the token contract, recipient, actual Transfer event, account reference, exact amount, block and confirmations. The expiry is calculated from the block timestamp. The proof is saved in Auth app_metadata and cannot be extended by resubmission. Never accept a client timestamp or user-editable metadata. Readers can use their transaction hash to recover interrupted verification from the same account.

The static pages cache membership locally for display, ad hiding and browser-only reading tools. This cache is not suitable for authorizing protected server content. Notes and feed settings remain in this browser for each reader. Article access and basic bookmarks remain free.
