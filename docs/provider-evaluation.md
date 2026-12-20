# Tether provider decision record — 2026-12-20

Status: **candidate only; no service contracted, no live payment enabled.**

## Decision
Evaluate PayKeeper first because it documents conditional escrow, per-deal wallets, evidence/release rules, multi-destination payouts, hosted bank-payment links and optional embedded card checkout. It says its escrow agent is PayKeeper in Utah or a partner bank in other jurisdictions. Verify the specific legal/contractual structure independently with counsel; do not infer Tether is exempt from licensing. Confirm eligibility for both buyer-to-seller goods and freelance/service deals and exact scope of provider dispute authority. Keep Stripe available only for a separately approved model, not as an unapproved escrow substitute.

PayKeeper documents a distinct sandbox: https://app-dev.paykeeper.com/api/public/escrow. Its organization-specific fees/presets require enabled organization credentials; bank funding may remain pending and card/Apple Pay requires provider approval/configuration. The documented example fee schedule is illustrative, **not** Tether's quote. A wallet must have cleared funds and cover all fees. Do not promise instant cleared funds, automatic release, Apple Pay availability or a universal provider fee.

- PayKeeper product and onboarding: https://paykeeper.com/marketplaces/
- API documentation: https://docs.paykeeper.com/reference/getting-started-with-your-api
- Provider statement about legal structure: https://paykeeper.com/licensing-regulatory-compliance/

Fallbacks:
- Escrow.com: California DFPI lists Internet Escrow Services, Inc. as an online licensed escrow provider. It supports milestones and its independent sandbox. Its published standard USD rate for $0–$5,000 is 2.6% with $50 minimum as of this research; API partner pricing must be negotiated. This does not fit the initial low-ticket fee schedule without a different commercial agreement. https://www.escrow.com/api/docs/basics and https://www.escrow.com/fee-calculator
- Trustap: documented in-person, courier and digital transactions, guest users, dispute hold and seller KYC. Its advertised marketplace plans include monthly/fixed/variable fees above Tether's initial pricing. Verify eligibility, country, regulatory structure, commercial terms and whether a 48-hour condition plus services are permitted. https://docs.trustap.com/docs/guides/transactions/transaction-intro and https://www.trustap.com/pricing
- California regulator guidance: https://dfpi.ca.gov/regulated-industries/escrow-law/about-the-escrow-law/
- Stripe explicitly does not provide escrow accounts or services: https://docs.stripe.com/connect/manual-payouts

## No-money preflight
The isolated `inspectPayKeeperSandbox` module only reads the fixed sandbox wallet-presets endpoint using operator-supplied dedicated sandbox credentials. It rejects unknown/live modes and redirects, limits response size and time, and returns only allowlisted fields. No application route imports it; no credential is set or provider call executed during ordinary tests/build. It does not create wallets, deposits, checkout sessions, fees, payout requests or move money. Its policy flag is an operator attestation, not authentication of sandbox credentials; credentials must originate from the sandbox console. The tests mock all transport. No integration agreement, payment integration or actual pricing is verified.

The accompanying `evaluateQuotedCost` compares the existing Tether fee against a verified **all-in** per-deal provider cost, not a guessed provider rate. The original 1.5% / $2 minimum / $49 P2P cap remains a hypothetical business model until fees, expected refunds, fraud, chargebacks, taxes and operating costs are assessed.

## Approval and sandbox onboarding checklist
1. Request a dedicated no-charge sandbox, a named integration contact and written eligibility for Tether's US P2P/B2B use cases. Ask who is escrow agent of record for each jurisdiction and what is required of Tether.
2. Obtain full minimums, fixed/variable charges, onboarding/subscription fees, funding/return/refund/dispute fees, transfer costs, insurance and settlement times. Ask about approved personal payment amounts, in-person handoff, digital work, multiple milestones and 48-hour release exceptions; no live contract or spend authorized.
3. Run the read-only preset probe via a trusted server with sandbox credentials. Do not paste secrets into chat or commit them; use sensitive write-only environment variables when provider integration is authorized.
4. Implement dedicated sandbox wallet bindings, exact cents/fee accounting, signed webhook validation using provider specifications, durable idempotency and ordered reconciliation, cleared-funds confirmation, seller KYC, returns/refunds and a dispute hold. A QR scan or uploaded file is evidence, not authority to move funds. Actual provider terms and decisions control any release; AI mediation remains nonbinding and must never command payments.
5. Run real provider sandbox end-to-end acceptance separately from Tether's simulation suite. Prove no duplicate disbursements, distinguish pending/posted/returned payments, test failure and dispute recovery; leave timed release disabled until approved.
6. Only consider a production pilot following written provider approval, jurisdictional legal review, verified commercial terms, independent security review and explicit production authorization. Never use a customer-funds test transaction.
