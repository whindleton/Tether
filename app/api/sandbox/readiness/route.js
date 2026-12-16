import {sandboxReadiness,result} from '../../../../lib/sandbox-store.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){return result(await sandboxReadiness());}
