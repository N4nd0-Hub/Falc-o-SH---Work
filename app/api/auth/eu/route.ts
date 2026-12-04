import { usuarioAtual } from "@/lib/server/sessao";
export const dynamic = "force-dynamic";
export async function GET() {
  try { const email = await usuarioAtual(); return Response.json({ email }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ email: null, erro: "Banco indisponível" }, { status: 503 }); }
}
