import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildQaDecision,makeBuildRouteFetcher} from '../lib/build-qa.mjs';
const commit='a'.repeat(40),oidc='fictional-workload-identity-for-sandbox-testing-only';
const env={TETHER_HOSTED_QA_COMMIT:commit,VERCEL_GIT_COMMIT_SHA:commit,VERCEL:'1',VERCEL_ENV:'production',VERCEL_GIT_REPO_OWNER:'whindleton',VERCEL_GIT_REPO_SLUG:'Tether',SUPABASE_URL:'https://klmzcrsrkrrqhyeconzd.supabase.co',TETHER_SANDBOX_BRIDGE:'oidc',VERCEL_OIDC_TOKEN:oidc,TETHER_SANDBOX_CREATOR_KEY:'fictional-test-key-which-is-not-a-secret'};
test('build QA requires explicit exact commit and dedicated production sandbox identity',()=>{
 assert.equal(buildQaDecision({}),'skip');
 assert.equal(buildQaDecision({...env,TETHER_HOSTED_QA_COMMIT:'invalid'}),'blocked');
 assert.equal(buildQaDecision({...env,VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)}),'skip');
 assert.equal(buildQaDecision(env),'run');
 for(const k of ['VERCEL','VERCEL_ENV','VERCEL_GIT_REPO_OWNER','VERCEL_GIT_REPO_SLUG','SUPABASE_URL','TETHER_SANDBOX_BRIDGE','VERCEL_OIDC_TOKEN','TETHER_SANDBOX_CREATOR_KEY'])assert.equal(buildQaDecision({...env,[k]:undefined}),'blocked',k);
 assert.equal(buildQaDecision({...env,VERCEL_ENV:'preview'}),'blocked');
 assert.equal(buildQaDecision({...env,SUPABASE_URL:'https://other.invalid'}),'blocked');
});
test('build route adapter rejects unexpected paths and methods before any network access',async()=>{
 const fetcher=makeBuildRouteFetcher(oidc);
 for(const [path,method] of [['https://example.invalid','POST'],['/api/cron/auto-release','GET'],['/api/sandbox/vaults','GET'],['/api/sandbox/vaults/'+'a'.repeat(24)+'/file','POST'],['/api/sandbox/vaults/invalid','GET']])await assert.rejects(()=>fetcher(path,{method}));
 assert.throws(()=>makeBuildRouteFetcher('bad'));
});
