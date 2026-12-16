import {create,body,error,result} from '../../../../lib/sandbox-store.mjs';
export const runtime='nodejs';
export async function POST(request){
 try{return result(await create(await body(request)),201)}catch(e){return error(e)}
}
