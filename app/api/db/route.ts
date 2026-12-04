import { ESQUEMA, q as qBase } from "@/lib/server/db";

// cria tabelas novas automaticamente na primeira vez que forem usadas
let esquemaOk = false;
async function q<T = Record<string, unknown>>(t: string, p: unknown[] = []): Promise<T[]> {
  try { return await qBase<T>(t, p); }
  catch (e) {
    if (esquemaOk || !/does not exist/i.test(e instanceof Error ? e.message : "")) throw e;
    for (const c of ESQUEMA.split(/;\s*\n/).map(x => x.trim()).filter(Boolean)) await qBase(c);
    esquemaOk = true;
    return await qBase<T>(t, p);
  }
}
import { erroJson, exigirMembro, Resposta } from "@/lib/server/sessao";

// API de dados do site: só para pessoas com acesso (tabela membros).
// Recebe uma consulta simples (tabela, filtros por igualdade, ordem) e monta o SQL com parâmetros.

type Tipo = "text" | "num" | "int" | "bool" | "date" | "ts" | "json" | "arr" | "uuid";
const T: Record<string, Record<string, Tipo>> = {
  membros: { email: "text", nome: "text", criado_em: "ts" },
  empresa: { id: "int", razao_social: "text", nome_fantasia: "text", cnpj: "text", inscricao_estadual: "text", inscricao_municipal: "text", endereco: "text", municipio: "text", uf: "text", telefone: "text", email: "text", representante_legal: "text", cpf_representante: "text", cargo_representante: "text", responsavel_tecnico: "text", crea_responsavel: "text", profissao_responsavel: "text", dados_bancarios: "text", capital_social: "num", patrimonio_liquido: "num", liquidez_geral: "num", liquidez_corrente: "num", solvencia_geral: "num", data_balanco: "date", atualizado_em: "ts" },
  documentos: { id: "uuid", tipo: "text", titulo: "text", numero: "text", emissao: "date", validade: "date", arquivo_path: "text", arquivo_nome: "text", observacao: "text", criado_em: "ts", atualizado_em: "ts" },
  config_busca: { id: "int", palavras: "arr", ufs: "arr", valor_min: "num", valor_max: "num", ultima_visita: "ts", atualizado_em: "ts" },
  licitacoes: { id: "uuid", pncp_id: "text", orgao_cnpj: "text", ano: "int", sequencial: "int", titulo: "text", objeto: "text", orgao_nome: "text", unidade_nome: "text", municipio: "text", uf: "text", modalidade: "text", valor_estimado: "num", abertura: "ts", encerramento: "ts", link_origem: "text", situacao: "text", notas: "text", relatorio: "json", relatorio_em: "ts", dados: "json", ocr: "json", fonte: "text", criado_em: "ts", atualizado_em: "ts" },
  orcamentos: { id: "text", titulo: "text", cliente: "text", municipio: "text", valor_proposta: "num", dados: "json", licitacao_id: "uuid", arquivado: "bool", criado_em: "ts", atualizado_em: "ts" },
  cotacoes_sefaz: { coep: "text", status: "text", alerta: "text", viproc: "text", objeto: "text", promotor: "text", termo: "text", entrega: "text", tipo_aquisicao: "text", acolhimento: "ts", abertura: "ts", acompanhando: "bool", notas: "text", posicao: "int", participantes: "int", nosso_valor: "num", melhor_valor: "num", detalhe: "json", historico: "json", visto_em: "ts", criado_em: "ts", atualizado_em: "ts" },
  acervos: { id: "uuid", tipo: "text", titulo: "text", numero: "text", profissional: "text", observacao: "text", obras: "json", arquivo_path: "text", arquivo_nome: "text", criado_em: "ts", atualizado_em: "ts" },
};
const CHAVE: Record<string, string> = { membros: "email", empresa: "id", documentos: "id", config_busca: "id", licitacoes: "id", orcamentos: "id", acervos: "id", cotacoes_sefaz: "coep" };

type Consulta = {
  tabela: string; op: "select" | "insert" | "update" | "upsert" | "delete";
  colunas?: string; filtros?: [string, unknown][]; ordem?: [string, boolean, boolean | undefined][]; limite?: number;
  contar?: boolean; soCabecalho?: boolean; valores?: Record<string, unknown> | Record<string, unknown>[]; conflito?: string; retornar?: boolean;
};

const ident = (s: string) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Resposta(400, "Nome inválido"); return `"${s}"`; };
const leitura = (c: string, t: Tipo) => t === "num" ? `${ident(c)}::float8 as ${ident(c)}` : t === "date" ? `${ident(c)}::text as ${ident(c)}` : ident(c);
const escrita = (t: Tipo, v: unknown) => v === null || v === undefined ? null : t === "json" ? JSON.stringify(v) : v;
const cast = (t: Tipo) => t === "json" ? "::jsonb" : t === "arr" ? "::text[]" : t === "uuid" ? "::uuid" : t === "date" ? "::date" : t === "ts" ? "::timestamptz" : t === "num" ? "::numeric" : "";

export async function POST(req: Request) {
  try {
    await exigirMembro();
    const c = await req.json() as Consulta;
    const cols = T[c.tabela];
    if (!cols) throw new Resposta(400, "Tabela inválida");
    const tab = ident(c.tabela);
    const params: unknown[] = [];
    const p = (v: unknown) => { params.push(v); return `$${params.length}`; };
    const tipo = (col: string) => { const t = cols[col]; if (!t) throw new Resposta(400, `Coluna inválida: ${col}`); return t; };
    const where = (c.filtros || []).map(([col, v]) => v === null ? `${ident(col)} is null` : `${ident(col)} = ${p(escrita(tipo(col), v))}${cast(tipo(col))}`);
    const whereSql = where.length ? ` where ${where.join(" and ")}` : "";
    const lista = !c.colunas || c.colunas.trim() === "*" ? Object.keys(cols) : c.colunas.split(",").map(s => s.trim()).filter(Boolean);
    const selecao = lista.map(col => leitura(col, tipo(col))).join(", ");

    if (c.op === "select") {
      let total: number | null = null;
      if (c.contar) total = Number((await q<{ n: number }>(`select count(*)::int as n from ${tab}${whereSql}`, params))[0].n);
      if (c.soCabecalho) return Response.json({ data: null, count: total });
      const ordem = (c.ordem || []).map(([col, asc, nf]) => { tipo(col); return `${ident(col)} ${asc === false ? "desc" : "asc"}${nf === undefined ? "" : nf ? " nulls first" : " nulls last"}`; });
      const sqlTxt = `select ${selecao} from ${tab}${whereSql}${ordem.length ? ` order by ${ordem.join(", ")}` : ""}${c.limite ? ` limit ${Math.min(1000, Math.max(1, Math.floor(c.limite)))}` : ""}`;
      return Response.json({ data: await q(sqlTxt, params), count: total });
    }
    if (c.op === "delete") {
      if (!where.length) throw new Resposta(400, "Apagar exige filtro");
      await q(`delete from ${tab}${whereSql}`, params);
      return Response.json({ data: null });
    }
    if (c.op === "update") {
      if (!where.length) throw new Resposta(400, "Atualizar exige filtro");
      const v = c.valores as Record<string, unknown>;
      // monta set + where com a numeração de parâmetros própria
      const p2: unknown[] = []; const pp = (x: unknown) => { p2.push(x); return `$${p2.length}`; };
      const sets2 = Object.keys(v).filter(k => cols[k] && k !== CHAVE[c.tabela]).map(k => `${ident(k)} = ${pp(escrita(cols[k], v[k]))}${cast(cols[k])}`);
      const where2 = (c.filtros || []).map(([col, val]) => val === null ? `${ident(col)} is null` : `${ident(col)} = ${pp(escrita(tipo(col), val))}${cast(tipo(col))}`);
      if (!sets2.length) return Response.json({ data: null });
      const rows = await q(`update ${tab} set ${sets2.join(", ")} where ${where2.join(" and ")}${c.retornar ? ` returning ${selecao}` : ""}`, p2);
      return Response.json({ data: c.retornar ? rows : null });
    }
    // insert / upsert
    const linhas = Array.isArray(c.valores) ? c.valores : [c.valores || {}];
    if (!linhas.length) return Response.json({ data: [] });
    const chaves = [...new Set(linhas.flatMap(l => Object.keys(l)))].filter(k => cols[k]);
    const valores = linhas.map(l => `(${chaves.map(k => `${p(escrita(cols[k], l[k]))}${cast(cols[k])}`).join(", ")})`);
    let sqlTxt = `insert into ${tab} (${chaves.map(ident).join(", ")}) values ${valores.join(", ")}`;
    if (c.op === "upsert") {
      const conf = c.conflito || CHAVE[c.tabela]; tipo(conf);
      const upd = chaves.filter(k => k !== conf && k !== CHAVE[c.tabela]).map(k => `${ident(k)} = excluded.${ident(k)}`);
      sqlTxt += ` on conflict (${ident(conf)}) ${upd.length ? `do update set ${upd.join(", ")}` : "do nothing"}`;
    }
    const rows = await q(`${sqlTxt}${c.retornar ? ` returning ${selecao}` : ""}`, params);
    return Response.json({ data: c.retornar ? rows : null });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (/duplicate key/i.test(m)) return Response.json({ erro: "duplicate key value" }, { status: 409 });
    return erroJson(e);
  }
}
