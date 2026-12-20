// Use the installed, pinned Next.js CLI with optional telemetry disabled,
// including in Vercel builds and developer environments.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const next=fileURLToPath(new URL('../node_modules/next/dist/bin/next',import.meta.url));
const result=spawnSync(process.execPath,[next,'build'],{
 stdio:'inherit',
 env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'}
});
process.exitCode=result.status===0?0:1;
