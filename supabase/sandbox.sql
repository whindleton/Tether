-- Hosted sandbox only: synthetic transaction data, never linked to live payment tables.
create table public.sandbox_vaults (
 code text primary key check (code ~ '^[a-f0-9]{24}$'),
 buyer_hash text not null check (buyer_hash ~ '^[a-f0-9]{64}$'),
 seller_hash text not null check (seller_hash ~ '^[a-f0-9]{64}$'),
 title text not null check (char_length(title) between 1 and 100),
 terms text not null check (char_length(terms) between 1 and 300),
 amount_cents integer not null check (amount_cents between 1 and 100000000),
 kind text not null check (kind in ('p2p','b2b')),
 fee_split text not null check (fee_split in ('split','buyer','seller')),
 method text not null check (method in ('file','qr')),
 status text not null default 'draft' check (status in ('draft','funded','proof_submitted','disputed','released')),
 revision integer not null default 0 check (revision >= 0),
 due_at timestamptz,
 proof_summary text check (char_length(proof_summary) between 1 and 500),
 handoff_hash text check (handoff_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now() + interval '7 days'),
 check (buyer_hash <> seller_hash)
);
alter table public.sandbox_vaults enable row level security;
revoke all on public.sandbox_vaults from public, anon, authenticated, service_role;
grant select,insert,update on public.sandbox_vaults to service_role;
create index sandbox_vaults_expiry_idx on public.sandbox_vaults(expires_at);
