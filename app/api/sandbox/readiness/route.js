import {workloadToken,sandboxReadiness,result} from '../../../../lib/sandbox-store.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request){return result(await sandboxReadiness(fetch,workloadToken(request)));}
