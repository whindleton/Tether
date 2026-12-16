# Tether — isolated no-money sandbox v0.4.0

The invitation-only persistent sandbox creates buyer and seller capability links at /v/[shortCode]. Bearer links authorize separate roles, not verified identities. Keep them private; they expire after seven days. Reopen the original link if the page reloads. Use fictional details only. The original browser-only demo remains at /demo.

## Browser-only setup

1. Apply supabase/sandbox.sql only to a new dedicated sandbox database; apply supabase/sandbox_v03.sql as the next migration. Both have already been applied to Tether's dedicated project.
2. In the Vercel project settings add server-only environment variables SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TETHER_SANDBOX_CREATOR_KEY (random 32+ character tester key), TETHER_SANDBOX_CRON_SECRET (a separate random 32+ character scheduler key). Never commit real values. The server rejects unconfigured requests.
3. Deploy only to an approved no-extra-cost environment. Share tester key privately. Do not add a recurring schedule until hosting cost and security are verified.
4. Create a fictional deal; open both links separately. Simulate funding, use QR or file approval, or dispute and negotiate. QR frames are decoded locally in the browser. The buyer must explicitly confirm a scanned handoff. The seller can upload a small fictional UTF-8 .txt file (32 KiB max); only the two authorized roles can download it. Text is served as attachment with hash verification. No public storage URLs. File contents do not leave the sandbox database except for authorized downloads.
5. The protected GET /api/cron/auto-release invokes the database scheduler RPC for up to 100 eligible sandbox vaults; it rejects missing or wrong bearer scheduler secrets. Only due proof-submitted file deals can be marked simulated released. Expired and disputed rows are excluded. No actual schedule is activated.
6. In a dispute both parties may submit one proposed seller share and fictional reason. The arithmetic midpoint is nonbinding, excludes fees, and requires no AI service. Acknowledging the result never releases a disputed vault. Actual AI analysis is not connected.

No Stripe, SMS or external AI calls occur. All monetary states are simulations. QR camera scanning needs a secure context and permission; manual code entry remains available. Text uploads deliberately exclude PDFs, images and executables. Expired rows require authorized cleanup. Identity verification, rate limits, secure account/session revocation, malware scanning for expanded evidence types, signed test payment webhooks, seller onboarding, reconciliation, full security review, provider and regulatory approval still required for any production financial operations. Make repository private before proprietary integration. Never use real funds.

## Development
Node 24.x. Run npm ci, npm test, npm run build, npm run dev. Dependencies and the lockfile are pinned. All tests use fictional fixtures or mock requests.

Deployment verification: visit /status (or GET /api/sandbox/readiness). This read-only check uses a bounded HEAD request to the isolated sandbox table, returns no row data or credential values, and distinguishes missing setup from a failed connection. The scheduled job remains disabled; do not grant new cron-management privileges or configure a recurring job without explicit security approval. The browser demo still works independently of the database.

### Hosted keyless storage (sandbox only)
The dedicated Supabase Edge Function tether-sandbox-bridge accepts only short-lived signed Vercel workload tokens for the exact team, project and production hosting target (which hosts the protected no-money sandbox). It accesses only sandbox_vaults, using the provider-managed server key inside Supabase. Set TETHER_SANDBOX_BRIDGE=oidc and SUPABASE_URL in Vercel; retain TETHER_SANDBOX_CREATOR_KEY for invitation-only creation. No service-role credential needs to be exported to Vercel. Local tests retain the direct REST fixture path. The bridge will not execute a scheduler RPC, transfer money, or access other tables. Preview and development tokens are denied. The signed identity and allowed operation policy are tested; independent security review is required before using this pattern in production financial operations.

### Bridge transition defense
The bridge independently checks the current row, participant role, exact mutation shape, permitted state transitions, evidence digest, bounded 48-hour deadline, and one-time dispute submissions before applying the revision-guarded update. The application remains responsible for validating the original QR handoff secret; the bridge checks that a handoff was issued. A disputed vault cannot be released by any bridge participant operation. Automated tests use a mocked database at the bridge boundary, not actual hosted transactions.
