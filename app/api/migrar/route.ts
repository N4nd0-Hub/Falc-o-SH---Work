import { timingSafeEqual } from "node:crypto";
import { put } from "@vercel/blob";
import { ESQUEMA, q } from "@/lib/server/db";

// Rota de uso único para trazer os dados do Supabase antigo. Removida depois da migração.
export const maxDuration = 60;

function autorizado(req: Request) {
  const t = process.env.MIGRACAO_TOKEN || "", h = req.headers.get("x-migracao") || "";
  return t.length >= 32 && h.length === t.length && timingSafeEqual(Buffer.from(t), Buffer.from(h));
}
const COLS: Record<string, string[]> = {
  membros: ["email", "nome", "criado_em"],
  usuarios: ["email", "senha_hash", "criado_em"],
  empresa: ["id", "razao_social", "nome_fantasia", "cnpj", "inscricao_estadual", "inscricao_municipal", "endereco", "municipio", "uf", "telefone", "email", "representante_legal", "cpf_representante", "cargo_representante", "responsavel_tecnico", "crea_responsavel", "profissao_responsavel", "dados_bancarios", "capital_social", "patrimonio_liquido", "liquidez_geral", "liquidez_corrente", "solvencia_geral", "data_balanco", "atualizado_em"],
  config_busca: ["id", "palavras", "ufs", "valor_min", "valor_max", "ultima_visita", "atualizado_em"],
  documentos: ["id", "tipo", "titulo", "numero", "emissao", "validade", "arquivo_path", "arquivo_nome", "observacao", "criado_em", "atualizado_em"],
  licitacoes: ["id", "pncp_id", "orgao_cnpj", "ano", "sequencial", "titulo", "objeto", "orgao_nome", "unidade_nome", "municipio", "uf", "modalidade", "valor_estimado", "abertura", "encerramento", "link_origem", "situacao", "notas", "relatorio", "relatorio_em", "dados", "ocr", "criado_em", "atualizado_em"],
  orcamentos: ["id", "titulo", "cliente", "municipio", "valor_proposta", "dados", "licitacao_id", "arquivado", "criado_em", "atualizado_em"],
  acervos: ["id", "tipo", "titulo", "numero", "profissional", "observacao", "obras", "arquivo_path", "arquivo_nome", "criado_em", "atualizado_em"],
};
const JSONB = new Set(["relatorio", "dados", "ocr", "obras"]);

export async function POST(req: Request) {
  if (!autorizado(req)) return new Response("Não autorizado", { status: 401 });
  const passo = new URL(req.url).searchParams.get("passo");
  try {
    if (passo === "esquema") {
      const cmds = ESQUEMA.split(/;\s*\n/).map(s => s.trim()).filter(Boolean);
      for (const c of cmds) await q(c);
      return Response.json({ ok: true, comandos: cmds.length });
    }
    if (passo === "dados") {
      const d = await req.json() as Record<string, Record<string, unknown>[]>;
      const feito: Record<string, number> = {};
      for (const tabela of Object.keys(COLS)) {
        const linhas = d[tabela] || [];
        for (const l of linhas) {
          const cols = COLS[tabela].filter(c => c in l);
          const vals = cols.map(c => l[c] === null || l[c] === undefined ? null : JSONB.has(c) ? JSON.stringify(l[c]) : l[c]);
          const ph = cols.map((c, i) => `$${i + 1}${JSONB.has(c) ? "::jsonb" : ""}`);
          const pk = tabela === "membros" || tabela === "usuarios" ? "email" : "id";
          const upd = cols.filter(c => c !== pk).map(c => `"${c}" = excluded."${c}"`);
          await q(`insert into ${tabela} (${cols.map(c => `"${c}"`).join(", ")}) values (${ph.join(", ")}) on conflict ("${pk}") do update set ${upd.join(", ")}`, vals);
        }
        feito[tabela] = linhas.length;
      }
      return Response.json({ ok: true, feito });
    }
    if (passo === "arquivo") {
      const p = new URL(req.url).searchParams.get("p") || "";
      if (!/^(docs|acervo|editais|importacao)\//.test(p) || p.includes("..")) return new Response("Caminho inválido", { status: 400 });
      const b = await put(p, await req.arrayBuffer(), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: req.headers.get("content-type") || "application/pdf" });
      return Response.json({ ok: true, pathname: b.pathname });
    }
    if (passo === "conferir") {
      const r: Record<string, number> = {};
      for (const t of Object.keys(COLS)) r[t] = Number((await q<{ n: number }>(`select count(*)::int n from ${t}`))[0].n);
      return Response.json(r);
    }
    return new Response("Passo inválido", { status: 400 });
  } catch (e) { return Response.json({ erro: e instanceof Error ? e.message : String(e) }, { status: 500 }); }
}
