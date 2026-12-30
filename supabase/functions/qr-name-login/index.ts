const base = Deno.env.get("SUPABASE_URL");
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
Deno.serve(async (req: Request) => {
  const headers = {"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"apikey,authorization,content-type", "Access-Control-Allow-Methods":"POST,OPTIONS", "Cache-Control":"no-store"};
  const reply = (status: number, body: unknown = {}) => Response.json(body,{status,headers});
  if (req.method === "OPTIONS") return reply(200);
  if (req.method !== "POST" || Number(req.headers.get("content-length")) > 8192) return reply(400);
  try {
    const {name,password,check} = await req.json();
    if (typeof name !== "string" || !name.trim() || name.length > 80 || name.includes("@")) return reply(400);
    if (check !== true && (typeof password !== "string" || !password || password.length > 4096)) return reply(400);
    const match = await fetch(base+"/rest/v1/rpc/qr_name_match",{
      method:"POST", headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},
      body:JSON.stringify({p_name:name})
    });
    if (!match.ok) return reply(503);
    const {taken,email,id} = await match.json();
    if (check === true) return reply(200,{taken});
    if (!email || !id) return reply(400);
    const auth = await fetch(base+"/auth/v1/token?grant_type=password",{
      method:"POST", headers:{apikey:anon,"Content-Type":"application/json"},
      body:JSON.stringify({email,password})
    });
    if (!auth.ok) return reply(auth.status === 429 ? 429 : auth.status >= 500 ? 503 : 400);
    const session = await auth.json();
    if (session.user?.id !== id || !session.access_token) return reply(400);
    return reply(200,{access_token:session.access_token,refresh_token:session.refresh_token});
  } catch { return reply(503); }
});
