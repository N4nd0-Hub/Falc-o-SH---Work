import bcrypt from "bcryptjs";
import { q } from "@/lib/server/db";
import { criarSessao, erroJson } from "@/lib/server/sessao";

export async function POST(req: Request) {
  try {
    const { email, senha } = await req.json() as { email?: string; senha?: string };
    const e = String(email || "").trim().toLowerCase();
    const u = await q<{ senha_hash: string }>("select u.senha_hash from usuarios u join membros m on lower(m.email) = lower(u.email) where lower(u.email) = $1", [e]);
    // sempre compara, para não revelar se o e-mail existe
    const ok = await bcrypt.compare(String(senha || ""), u[0]?.senha_hash || "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
    if (!u.length || !ok) return Response.json({ erro: "E-mail ou senha incorretos." }, { status: 401 });
    await criarSessao(e);
    return Response.json({ ok: true });
  } catch (err) { return erroJson(err); }
}
