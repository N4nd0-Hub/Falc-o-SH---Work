import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { q } from "./db";

const NOME = "fsw_sessao";
const DIAS = 30;
const segredo = () => { const s = process.env.SESSION_SECRET; if (!s || s.length < 32) throw new Error("SESSION_SECRET não configurado"); return s; };
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const assinar = (dados: string) => b64(createHmac("sha256", segredo()).update(dados).digest());

export async function criarSessao(email: string) {
  const dados = b64(JSON.stringify({ e: email.toLowerCase(), x: Date.now() + DIAS * 86400000 }));
  (await cookies()).set(NOME, `${dados}.${assinar(dados)}`, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: DIAS * 86400 });
}
export async function encerrarSessao() { (await cookies()).delete(NOME); }

/** E-mail da pessoa logada (e ainda com acesso), ou null. */
export async function usuarioAtual(): Promise<string | null> {
  const c = (await cookies()).get(NOME)?.value;
  if (!c) return null;
  const [dados, sig] = c.split(".");
  if (!dados || !sig) return null;
  const esperado = Buffer.from(assinar(dados)), recebido = Buffer.from(sig);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
  try {
    const { e, x } = JSON.parse(Buffer.from(dados, "base64url").toString()) as { e: string; x: number };
    if (Date.now() > x) return null;
    const m = await q("select 1 from membros where lower(email) = $1", [e]);
    return m.length ? e : null;
  } catch { return null; }
}

export async function exigirMembro(): Promise<string> {
  const e = await usuarioAtual();
  if (!e) throw new Resposta(401, "Faça login novamente.");
  return e;
}
export class Resposta extends Error { constructor(public status: number, msg: string) { super(msg); } }
export function erroJson(e: unknown) {
  if (e instanceof Resposta) return Response.json({ erro: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ erro: e instanceof Error ? e.message : "Erro interno" }, { status: 500 });
}
