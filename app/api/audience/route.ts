import { createPublicKey, verify } from "node:crypto";
import { report } from "../../lib/audienceCounts";

const key = createPublicKey({type:"spki", format:"der", key:Buffer.from("MCowBQYDK2VwAyEAbZCPzXSLiTKpbduWpRVw0BaQhh3IYyFsl/IEc85kh74=", "base64")});
export async function GET(req: Request) {
  const auth = /^Bearer (\d{13})\.([\w-]{86})$/.exec(req.headers.get("authorization") || "");
  const headers = {"Cache-Control":"private, no-store"};
  if (!auth || Math.abs(Date.now()-Number(auth[1])) > 60000 ||
    !verify(null, Buffer.from("VOSEKKO/audience/"+auth[1]), key, Buffer.from(auth[2],"base64url")))
    return new Response(null,{status:403,headers});
  try { return Response.json(await report(), {headers}); }
  catch { return new Response(null, {status:503,headers}); }
}
