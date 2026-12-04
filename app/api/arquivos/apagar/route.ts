import { del } from "@vercel/blob";
import { erroJson, exigirMembro } from "@/lib/server/sessao";

export async function POST(req: Request) {
  try {
    await exigirMembro();
    const { caminhos } = await req.json() as { caminhos?: string[] };
    const lista = (caminhos || []).filter(c => typeof c === "string" && c && !c.includes(".."));
    if (lista.length) await del(lista);
    return Response.json({ ok: true });
  } catch (e) { return erroJson(e); }
}
