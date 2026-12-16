-- Isolated no-money sandbox only. No provider or production-table access.
alter table public.sandbox_vaults
 add column proof_file_name text,
 add column proof_file_text text,
 add column proof_file_sha256 text,
 add column buyer_position jsonb,
 add column seller_position jsonb,
 add column buyer_acknowledged boolean not null default false,
 add column seller_acknowledged boolean not null default false,
 add constraint sandbox_proof_text_valid check (
  (proof_file_name is null and proof_file_text is null and proof_file_sha256 is null)
  or (proof_file_name is not null and proof_file_text is not null and proof_file_sha256 is not null
      and proof_file_name ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}[.]txt$'
      and octet_length(proof_file_text) between 1 and 32768
      and proof_file_sha256 ~ '^[a-f0-9]{64}$')
 );
create function public.release_due_sandbox_vaults(p_limit integer default 100)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare changed integer;
begin
 if p_limit is null or p_limit < 1 or p_limit > 1000 then
  raise exception 'Invalid sandbox batch size' using errcode = '22023';
 end if;
 with eligible as (
  select v.code from public.sandbox_vaults v
  where v.status='proof_submitted' and v.method='file'
    and v.proof_summary is not null and v.due_at <= statement_timestamp()
    and v.expires_at > statement_timestamp()
  order by v.due_at,v.code limit p_limit for update skip locked
 )
 update public.sandbox_vaults v
 set status='released', revision=v.revision+1, handoff_hash=null
 from eligible e
 where v.code=e.code and v.status='proof_submitted' and v.expires_at > statement_timestamp();
 get diagnostics changed = row_count;
 return changed;
end;
$$;
revoke all on function public.release_due_sandbox_vaults(integer) from public, anon, authenticated;
grant execute on function public.release_due_sandbox_vaults(integer) to service_role;
create index sandbox_vaults_due_idx on public.sandbox_vaults(due_at,code)
where status='proof_submitted' and method='file';
