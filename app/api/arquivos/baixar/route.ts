import { get } from "@vercel/blob";
import { erroJson, exigirMembro } from "@/lib/server/sessao";

export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    await exigirMembro();
    const p = new URL(req.url).searchParams.get("p") || "";
    if (!p || p.includes("..")) return new Response("Arquivo inválido", { status: 400 });
    const r = await get(p, { access: "private" });
    if (!r || r.statusCode !== 200 || !r.stream) return new Response("Arquivo não encontrado", { status: 404 });
    const nome = p.split("/").pop() || "arquivo";
    return new Response(r.stream, { headers: { "Content-Type": r.blob.contentType || "application/octet-stream", "Content-Disposition": `inline; filename="${nome.replace(/"/g, "")}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  } catch (e) { return erroJson(e); }
}
