# Tether — isolated no-money sandbox

The original interactive browser demo remains at /demo. The new invitation-only persistent demo creates buyer and seller capability links for /v/[shortCode]. These bearer links authorize separate roles, not verified identities. They must be kept private, expire in seven days, and grant access only to synthetic test vaults. Reopen the original link if the page is reloaded. No money, phone numbers, payment credentials or customer data should be entered.

## Browser-only setup
1. Apply supabase/sandbox.sql to the dedicated Tether project (never a production payment project).
2. In the Vercel project settings add server-only environment variables SUPABASE_URL (the dedicated project URL), SUPABASE_SERVICE_ROLE_KEY (secret/service role; never public), and TETHER_SANDBOX_CREATOR_KEY (a unique random 32+ character private tester key).
3. Deploy only to an approved no-extra-cost environment. Share the tester key privately with authorized testers; never commit any secret.
4. Create a fictional vault, individually open its buyer and seller links, simulate funding, delivery note or handoff code, approval, and dispute. The backend checks bearer capabilities, expiry and atomic revision changes. No Stripe, SMS, cron or AI calls are made. All monetary states are simulations.

The handoff code is one-use and must be saved when generated. No QR rendering, file uploads, auto-release job, collection/deletion schedule, or actual identity verification is implemented. Expired rows require authorized cleanup. Do not use this setup for real transactions. Rate limits, session revocation, verified identities, evidence upload security, signed test payment webhooks, provider onboarding, reconciliation, formal security review, provider and regulatory approval are required before further financial integration. Make repository private before proprietary code. Use no real funds.

## Development
Node 22+. npm install, npm test, npm run build, npm run dev. Direct dependencies are pinned; generate and commit lockfile before production.
