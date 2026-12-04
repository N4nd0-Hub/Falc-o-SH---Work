import bcrypt from "bcryptjs";
import { q } from "@/lib/server/db";
import { criarSessao, erroJson } from "@/lib/server/sessao";

// Primeiro acesso: só para e-mails liberados em "Pessoas com acesso" e que ainda não têm senha.
export async function POST(req: Request) {
  try {
    const { email, senha } = await req.json() as { email?: string; senha?: string };
    const e = String(email || "").trim().toLowerCase(), s = String(senha || "");
    if (s.length < 6) return Response.json({ erro: "A senha precisa ter pelo menos 6 caracteres." }, { status: 400 });
    const m = await q("select 1 from membros where lower(email) = $1", [e]);
    if (!m.length) return Response.json({ erro: "Este e-mail ainda não foi liberado. Peça para alguém da empresa adicionar você em Empresa → Pessoas com acesso." }, { status: 403 });
    const ja = await q("select 1 from usuarios where lower(email) = $1", [e]);
    if (ja.length) return Response.json({ erro: "Este e-mail já tem senha. Use a aba Entrar." }, { status: 409 });
    await q("insert into usuarios (email, senha_hash) values ($1, $2)", [e, await bcrypt.hash(s, 10)]);
    await criarSessao(e);
    return Response.json({ ok: true });
  } catch (err) { return erroJson(err); }
}
