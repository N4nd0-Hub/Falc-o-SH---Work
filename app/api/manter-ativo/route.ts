// Chamado todo dia pela Vercel (vercel.json → crons). O plano grátis do Supabase pausa
// projetos sem uso por 7 dias; esta consulta leve conta como uso e mantém o banco ligado.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://yejmguxfbfdtuatpwufp.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY || "sb_publishable_YBmkNocT3Ibd4TCmfg-61g_LUFBmO3v";

export const dynamic = "force-dynamic";

export async function GET() {
  const [rest, auth] = await Promise.all([
    fetch(`${URL}/rest/v1/config_busca?select=id&limit=1`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` }, cache: "no-store" }).then(r => r.status).catch(() => 0),
    fetch(`${URL}/auth/v1/health`, { headers: { apikey: KEY }, cache: "no-store" }).then(r => r.status).catch(() => 0),
  ]);
  return Response.json({ ok: rest > 0 && rest < 500, rest, auth, em: new Date().toISOString() });
}
