import "server-only";
import { neon } from "@neondatabase/serverless";

let cliente: ReturnType<typeof neon> | null = null;
export function sql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("Banco de dados não configurado (DATABASE_URL).");
  if (!cliente) cliente = neon(url);
  return cliente;
}
export async function q<T = Record<string, unknown>>(texto: string, params: unknown[] = []): Promise<T[]> {
  return (await sql().query(texto, params)) as T[];
}

// Estrutura do banco (criada/atualizada automaticamente)
export const ESQUEMA = `
create extension if not exists pgcrypto;
create table if not exists membros (email text primary key, nome text, criado_em timestamptz not null default now());
create table if not exists usuarios (email text primary key, senha_hash text not null, criado_em timestamptz not null default now(), reset_token text, reset_expira timestamptz);
create table if not exists empresa (
  id int primary key default 1 check (id = 1),
  razao_social text, nome_fantasia text, cnpj text, inscricao_estadual text, inscricao_municipal text,
  endereco text, municipio text, uf text, telefone text, email text,
  representante_legal text, cpf_representante text, cargo_representante text,
  responsavel_tecnico text, crea_responsavel text, profissao_responsavel text, dados_bancarios text,
  capital_social numeric, patrimonio_liquido numeric, liquidez_geral numeric, liquidez_corrente numeric, solvencia_geral numeric,
  data_balanco date, atualizado_em timestamptz not null default now());
create table if not exists documentos (
  id uuid primary key default gen_random_uuid(), tipo text not null, titulo text not null, numero text,
  emissao date, validade date, arquivo_path text, arquivo_nome text, observacao text,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table if not exists config_busca (
  id int primary key default 1 check (id = 1),
  palavras text[] not null default array['espaço esportivo','areninha','quadra poliesportiva','reforma','ampliação','construção'],
  ufs text[] not null default array['CE'], valor_min numeric, valor_max numeric, ultima_visita timestamptz,
  atualizado_em timestamptz not null default now());
create table if not exists licitacoes (
  id uuid primary key default gen_random_uuid(), pncp_id text unique not null,
  orgao_cnpj text, ano int, sequencial int, titulo text, objeto text, orgao_nome text, unidade_nome text, municipio text, uf text,
  modalidade text, valor_estimado numeric, abertura timestamptz, encerramento timestamptz, link_origem text,
  situacao text not null default 'interesse', notas text, relatorio jsonb, relatorio_em timestamptz, dados jsonb, ocr jsonb,
  fonte text not null default 'pncp',
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table if not exists orcamentos (
  id text primary key, titulo text not null, cliente text, municipio text, valor_proposta numeric, dados jsonb not null,
  licitacao_id uuid references licitacoes(id) on delete set null, arquivado boolean not null default false,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table if not exists acervos (
  id uuid primary key default gen_random_uuid(), tipo text not null default 'outro', titulo text not null, numero text,
  profissional text, observacao text, obras jsonb not null default '[]'::jsonb, arquivo_path text, arquivo_nome text,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table if not exists cotacoes_sefaz (
  coep text primary key, status text, alerta text, viproc text, objeto text, promotor text, termo text, entrega text, tipo_aquisicao text,
  acolhimento timestamptz, abertura timestamptz, acompanhando boolean not null default true, notas text,
  posicao int, participantes int, nosso_valor numeric, melhor_valor numeric, detalhe jsonb, historico jsonb not null default '[]'::jsonb,
  visto_em timestamptz not null default now(), criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
insert into empresa (id) values (1) on conflict do nothing;
insert into config_busca (id) values (1) on conflict do nothing;
`;
