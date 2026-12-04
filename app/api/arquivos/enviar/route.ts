import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { erroJson, exigirMembro, Resposta } from "@/lib/server/sessao";

// Gera a autorização para o navegador enviar o arquivo direto ao Vercel Blob (privado), sem limite de 4,5 MB.
export async function POST(req: Request) {
  try {
    const body = await req.json() as HandleUploadBody;
    const r = await handleUpload({
      body, request: req,
      onBeforeGenerateToken: async pathname => {
        if (body.type === "blob.generate-client-token") await exigirMembro();
        if (!/^(docs|acervo|editais|importacao)\//.test(pathname) || pathname.includes("..")) throw new Resposta(400, "Caminho inválido");
        return { addRandomSuffix: false, allowOverwrite: false, maximumSizeInBytes: 60 * 1024 * 1024 };
      },
      onUploadCompleted: async () => {},
    });
    return Response.json(r);
  } catch (e) { return erroJson(e); }
}
