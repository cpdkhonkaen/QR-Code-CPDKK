const base = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const redirect = "https://cpdkhonkaen.github.io/QR-Code-CPDKK/manage.html";
Deno.serve(async (req: Request) => {
  const headers = {"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization,apikey,content-type", "Access-Control-Allow-Methods":"POST,OPTIONS", "Cache-Control":"no-store"};
  const reply = (status: number) => Response.json({ok:status===200},{status,headers});
  if (req.method === "OPTIONS") return reply(200);
  if (req.method !== "POST" || Number(req.headers.get("content-length")) > 8192) return reply(400);
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return reply(401);
  const caller = {apikey:anon,Authorization:auth};
  const admin = {apikey:service,Authorization:"Bearer "+service};
  try {
    const who = await fetch(base+"/auth/v1/user",{headers:caller});
    if (!who.ok) return reply(401);
    const user = await who.json();
    const gate = await fetch(base+"/rest/v1/rpc/can_manage_qr_logos",{method:"POST",headers:{...caller,"Content-Type":"application/json"},body:"{}"});
    if (!user.id || user.email !== "cpd.khonkaen@gmail.com" || !gate.ok || await gate.json() !== true) return reply(403);
    const {action,member,email,password} = await req.json();
    if (!["reset","send"].includes(action) || typeof member !== "string" || !/^[a-f0-9-]{36}$/i.test(member)) return reply(400);
    if (action === "reset" && (typeof password !== "string" || password.trim().length < 8 || password.length > 128)) return reply(422);
    const rows = await fetch(base+"/rest/v1/qr_members?select=auth_id,email&active=is.true&deleted_at=is.null&id=eq."+member,{headers:caller});
    if (!rows.ok) return reply(503);
    const [row] = await rows.json();
    if (!row?.auth_id || row.auth_id === user.id || !email || row.email !== email) return reply(409);
    const target = base+"/auth/v1/admin/users/"+row.auth_id;
    const lookup = await fetch(target,{headers:admin});
    if (!lookup.ok) return reply(409);
    const account = await lookup.json();
    if (account.id !== row.auth_id || account.email !== email || !account.user_metadata?.qr_name || account.is_anonymous || account.deleted_at) return reply(409);
    const reset = action === "reset";
    const res = await fetch(reset ? target : base+"/auth/v1/recover?redirect_to="+encodeURIComponent(redirect),{
      method:reset ? "PUT" : "POST",
      headers:{...(reset ? admin : {apikey:anon}),"Content-Type":"application/json"},
      body:JSON.stringify(reset ? {password} : {email})
    });
    return reply(res.ok ? 200 : res.status === 429 ? 429 : res.status === 422 ? 422 : 502);
  } catch { return reply(503); }
});
