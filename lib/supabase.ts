"use client";
// Camada de dados do site. Antes era o Supabase; agora fala com a API do próprio site
// (/api/db, /api/arquivos), que guarda tudo no Neon (Postgres) e no Vercel Blob privado.
// A interface imita a do supabase-js para as telas não precisarem mudar.

type Resultado<T = unknown> = { data: T | null; error: { message: string } | null; count?: number | null };
type Op = "select" | "insert" | "update" | "upsert" | "delete";

async function chamar<T>(url: string, corpo: unknown): Promise<Resultado<T>> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) window.dispatchEvent(new Event("fsw:sessao-expirada"));
    if (!r.ok) return { data: null, error: { message: j.erro || `Erro ${r.status}` } };
    return { data: j.data ?? null, error: null, count: j.count ?? null };
  } catch { return { data: null, error: { message: "Sem conexão com o servidor" } }; }
}

class Consulta<T = unknown> implements PromiseLike<Resultado<T>> {
  private c: Record<string, unknown>;
  private unico: "single" | "maybe" | null = null;
  constructor(tabela: string) { this.c = { tabela, op: "select", filtros: [], ordem: [] }; }
  select(colunas = "*", opts?: { count?: "exact"; head?: boolean }) {
    if (this.c.op === "select") { this.c.colunas = colunas; if (opts?.count) this.c.contar = true; if (opts?.head) this.c.soCabecalho = true; }
    else { this.c.retornar = true; this.c.colunas = colunas; }
    return this;
  }
  insert(valores: object | object[]) { this.c.op = "insert"; this.c.valores = valores; return this; }
  update(valores: object) { this.c.op = "update"; this.c.valores = valores; return this; }
  upsert(valores: object | object[], opts?: { onConflict?: string }) { this.c.op = "upsert"; this.c.valores = valores; this.c.conflito = opts?.onConflict; return this; }
  delete() { this.c.op = "delete" as Op; return this; }
  eq(col: string, v: unknown) { (this.c.filtros as unknown[]).push([col, v]); return this; }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) { (this.c.ordem as unknown[]).push([col, opts?.ascending !== false, opts?.nullsFirst]); return this; }
  limit(n: number) { this.c.limite = n; return this; }
  single() { this.unico = "single"; this.c.retornar = this.c.op !== "select" ? true : this.c.retornar; return this as unknown as Consulta<T>; }
  maybeSingle() { this.unico = "maybe"; return this as unknown as Consulta<T>; }
  private async executar(): Promise<Resultado<T>> {
    const r = await chamar<unknown[]>("/api/db", this.c);
    if (r.error || !this.unico) return r as Resultado<T>;
    const linhas = (r.data || []) as T[];
    if (this.unico === "single" && linhas.length !== 1) return { data: null, error: { message: "Registro não encontrado" } };
    return { data: (linhas[0] ?? null) as T, error: null };
  }
  then<A = Resultado<T>, B = never>(ok?: ((v: Resultado<T>) => A | PromiseLike<A>) | null, falha?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return this.executar().then(ok, falha);
  }
}

const armazenamento = {
  from: (_bucket: string) => ({
    async upload(caminho: string, arquivo: File | Blob, opts?: { contentType?: string }) {
      try {
        const { upload } = await import("@vercel/blob/client");
        const b = await upload(caminho, arquivo, { access: "private", handleUploadUrl: "/api/arquivos/enviar", contentType: opts?.contentType || (arquivo as File).type || undefined, multipart: arquivo.size > 8 * 1024 * 1024 });
        return { data: { path: b.pathname }, error: null };
      } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : "Falha no envio" } }; }
    },
    async createSignedUrl(caminho: string, _segundos: number) {
      return { data: { signedUrl: `/api/arquivos/baixar?p=${encodeURIComponent(caminho)}` }, error: null };
    },
    async remove(caminhos: string[]) { return chamar("/api/arquivos/apagar", { caminhos }); },
  }),
};

const cliente = {
  from: <T = unknown>(tabela: string) => new Consulta<T>(tabela),
  storage: armazenamento,
};
export function sb() { return cliente; }

export type Empresa = {
  id: number;
  razao_social: string | null; nome_fantasia: string | null; cnpj: string | null;
  inscricao_estadual: string | null; inscricao_municipal: string | null;
  endereco: string | null; municipio: string | null; uf: string | null; telefone: string | null; email: string | null;
  representante_legal: string | null; cpf_representante: string | null; cargo_representante: string | null;
  responsavel_tecnico: string | null; crea_responsavel: string | null; profissao_responsavel: string | null;
  dados_bancarios: string | null;
  capital_social: number | null; patrimonio_liquido: number | null;
  liquidez_geral: number | null; liquidez_corrente: number | null; solvencia_geral: number | null;
  data_balanco: string | null;
};

export type Documento = {
  id: string; tipo: string; titulo: string; numero: string | null;
  emissao: string | null; validade: string | null;
  arquivo_path: string | null; arquivo_nome: string | null; observacao: string | null;
  criado_em: string; atualizado_em: string;
};

export type Licitacao = {
  id: string; pncp_id: string; orgao_cnpj: string | null; ano: number | null; sequencial: number | null;
  titulo: string | null; objeto: string | null; orgao_nome: string | null; unidade_nome: string | null;
  municipio: string | null; uf: string | null; modalidade: string | null; valor_estimado: number | null;
  abertura: string | null; encerramento: string | null; link_origem: string | null;
  situacao: "interesse" | "analisando" | "participando" | "descartada" | "encerrada";
  notas: string | null; relatorio: unknown; relatorio_em: string | null; dados: unknown;
  criado_em: string; atualizado_em: string;
};

export type ConfigBusca = { id: number; palavras: string[]; ufs: string[]; valor_min: number | null; valor_max: number | null; ultima_visita: string | null };
