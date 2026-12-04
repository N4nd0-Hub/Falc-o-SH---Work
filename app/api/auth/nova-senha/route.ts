import bcrypt from "bcryptjs";
import { q } from "@/lib/server/db";
import { criarSessao, erroJson, usuarioAtual } from "@/lib/server/sessao";

// Troca de senha: com o link (token) ou, estando logado, informando a senha atual.
export async function POST(req: Request) {
  try {
    const { token, senha, atual } = await req.json() as { token?: string; senha?: string; atual?: string };
    const s = String(senha || "");
    if (s.length < 6) return Response.json({ erro: "A senha precisa ter pelo menos 6 caracteres." }, { status: 400 });
    let email: string | null = null;
    if (token) {
      const r = await q<{ email: string }>("select email from usuarios where reset_token = $1 and reset_expira > now()", [token]);
      if (!r.length) return Response.json({ erro: "Link vencido ou já usado. Peça um novo." }, { status: 400 });
      email = r[0].email;
    } else {
      email = await usuarioAtual();
      if (!email) return Response.json({ erro: "Faça login novamente." }, { status: 401 });
      const r = await q<{ senha_hash: string }>("select senha_hash from usuarios where lower(email) = $1", [email]);
      if (!r.length || !(await bcrypt.compare(String(atual || ""), r[0].senha_hash))) return Response.json({ erro: "Senha atual incorreta." }, { status: 400 });
    }
    await q("update usuarios set senha_hash = $1, reset_token = null, reset_expira = null where lower(email) = lower($2)", [await bcrypt.hash(s, 10), email]);
    await criarSessao(email!);
    return Response.json({ ok: true });
  } catch (err) { return erroJson(err); }
}
