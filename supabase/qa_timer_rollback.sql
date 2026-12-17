-- Operator-only no-money test. Requires an EMPTY isolated sandbox table.
-- The entire fixture is rolled back inside a PL/pgSQL subtransaction.
-- Never run against a financial or non-empty database.
do $qa$
declare n integer;
begin
 lock table public.sandbox_vaults in share row exclusive mode nowait;
 if exists (select 1 from public.sandbox_vaults) then
  raise exception 'QA requires an empty isolated sandbox table; no fixtures created';
 end if;
 begin
  insert into public.sandbox_vaults
   (code,buyer_hash,seller_hash,title,terms,amount_cents,kind,fee_split,method,status,revision,due_at,proof_summary,expires_at)
  select repeat(f.code,24),repeat('a',64),repeat('b',64),'Synthetic timer QA','Fictional only',10000,'p2p','split',f.method,f.status,3,
   statement_timestamp()+f.deadline, 'Synthetic proof', statement_timestamp()+f.expiry
  from (values
   ('1','file','proof_submitted',interval '-1 hour',interval '1 day'),
   ('2','file','proof_submitted',interval '1 hour',interval '1 day'),
   ('3','file','proof_submitted',interval '-1 hour',interval '-1 minute'),
   ('4','file','disputed',interval '-1 hour',interval '1 day'),
   ('5','qr','funded',interval '-1 hour',interval '1 day'),
   ('6','file','draft',interval '-1 hour',interval '1 day')
  ) as f(code,method,status,deadline,expiry);
  -- Exercise the same database RPC from this authorized operator session.
  n:=public.release_due_sandbox_vaults(100);
  if n<>1 then raise exception 'Expected exactly one eligible release'; end if;
  if not exists (select 1 from public.sandbox_vaults where code=repeat('1',24) and status='released' and revision=4 and handoff_hash is null) then
   raise exception 'Eligible simulated release or revision mismatch';
  end if;
  if exists (select 1 from public.sandbox_vaults where code<>repeat('1',24) and (status='released' or revision<>3)) then
   raise exception 'Ineligible vault changed';
  end if;
  n:=public.release_due_sandbox_vaults(100);
  if n<>0 then raise exception 'Timer replay was not idempotent'; end if;
  begin
   perform public.release_due_sandbox_vaults(0);
   raise exception 'Invalid batch accepted';
  exception when sqlstate '22023' then null;
  end;
  -- Deliberately abort only this inner subtransaction after all assertions.
  raise exception using errcode='PZ001',message='QA success; roll back synthetic fixtures';
 exception when sqlstate 'PZ001' then null;
 end;
 if exists (select 1 from public.sandbox_vaults) then raise exception 'QA rollback failed'; end if;
end;
$qa$;
select 'PASS: due-only release, revision, excluded states, idempotency, invalid batch and rollback' as timer_qa;
