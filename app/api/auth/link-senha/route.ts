import { randomBytes } from "node:crypto";
import { q } from "@/lib/server/db";
import { erroJson, exigirMembro } from "@/lib/server/sessao";

// Uma pessoa com acesso gera um link (válido por 24h) para outra criar uma senha nova.
// O link é enviado por WhatsApp/e-mail pela própria pessoa — o site não manda e-mail.
export async function POST(req: Request) {
  try {
    await exigirMembro();
    const { email } = await req.json() as { email?: string };
    const e = String(email || "").trim().toLowerCase();
    const u = await q("select 1 from usuarios where lower(email) = $1", [e]);
    if (!u.length) return Response.json({ erro: "Essa pessoa ainda não criou senha. Ela pode usar “Primeiro acesso”." }, { status: 404 });
    const token = randomBytes(24).toString("base64url");
    await q("update usuarios set reset_token = $1, reset_expira = now() + interval '24 hours' where lower(email) = $2", [token, e]);
    const origem = new URL(req.url).origin;
    return Response.json({ link: `${origem}/?nova-senha=${token}` });
  } catch (err) { return erroJson(err); }
}
