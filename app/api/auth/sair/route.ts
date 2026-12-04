import { encerrarSessao } from "@/lib/server/sessao";
export async function POST() { await encerrarSessao(); return Response.json({ ok: true }); }
