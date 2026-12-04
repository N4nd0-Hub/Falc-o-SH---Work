"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle, Save, Trophy } from "lucide-react";
import { Shell } from "@/components/Sidebar";
import { sb } from "@/lib/supabase";
import { linhaParaCotacao, lerPagina, type Cotacao, type Envio } from "@/lib/sefaz";
import { carregarConfig, dataHora } from "@/lib/dados";
import { norm } from "@/lib/requisitos";

export default function Importar() {
  const [envio, setEnvio] = useState<Envio | null | undefined>(undefined);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [palavras, setPalavras] = useState<string[]>([]);
  const [existentes, setExistentes] = useState<Map<string, Cotacao>>(new Map());
  const [mesmaAba, setMesmaAba] = useState(false);
  const [busy, setBusy] = useState(false), [feito, setFeito] = useState(""), [erro, setErro] = useState("");

  useEffect(() => {
    try {
      const h = window.location.hash.slice(1);
      const salvo = sessionStorage.getItem("fsw_s2gpr");
      if (salvo) sessionStorage.removeItem("fsw_s2gpr");
      if (!h && !salvo) { setEnvio(null); return; }
      const d = JSON.parse(h ? decodeURIComponent(h) : salvo!) as Envio;
      window.history.replaceState(null, "", "/cotacoes/importar");
      // se o navegador bloqueou a janela nova, o botão abre aqui mesmo, na aba do S2GPR
      setMesmaAba(!!h && !window.opener && window.history.length > 1);
      setEnvio(d);
    } catch { setEnvio(null); }
    carregarConfig().then(c => setPalavras(c.palavras));
    sb().from("cotacoes_sefaz").select("*").then(({ data }) => setExistentes(new Map(((data || []) as Cotacao[]).map(c => [c.coep, c]))));
  }, []);

  const relevante = (t: string) => palavras.some(p => norm(t).includes(norm(p)));
  const linhas = useMemo(() => envio?.tipo === "lista" ? envio.linhas.map(linhaParaCotacao) : [], [envio]);
  useEffect(() => {
    // pré-marca: as que já acompanhamos, as que têm proposta da Falcão e as que batem com as palavras de busca
    setMarcadas(new Set(linhas.filter(l => existentes.has(l.coep) || /j[áa] elaborou|contraproposta/i.test(l.alerta || "") || relevante(`${l.objeto} ${l.tipo_aquisicao}`)).map(l => l.coep)));
  }, [linhas, existentes, palavras]); // eslint-disable-line
  const resultado = useMemo(() => envio?.tipo === "pagina" ? lerPagina(envio) : null, [envio]);

  async function salvarLista() {
    setBusy(true); setErro("");
    const agora = new Date().toISOString();
    const rows = linhas.filter(l => marcadas.has(l.coep)).map(l => {
      const antes = existentes.get(l.coep);
      const hist = [...(antes?.historico || [])];
      const ultimo = hist[hist.length - 1];
      if (!ultimo || ultimo.status !== l.status || ultimo.alerta !== l.alerta) hist.push({ quando: agora, status: l.status, alerta: l.alerta });
      return { ...l, acompanhando: true, historico: hist.slice(-50), visto_em: agora, atualizado_em: agora };
    });
    if (!rows.length) { setBusy(false); setErro("Marque pelo menos uma cotação."); return; }
    const r = await sb().from("cotacoes_sefaz").upsert(rows, { onConflict: "coep" });
    setBusy(false);
    if (r.error) setErro(r.error.message); else setFeito(`${rows.length} cotaç${rows.length > 1 ? "ões salvas" : "ão salva"}.`);
  }
  async function salvarResultado() {
    if (!resultado?.coep || !envio || envio.tipo !== "pagina") return;
    setBusy(true); setErro("");
    const agora = new Date().toISOString();
    const antes = existentes.get(resultado.coep);
    const hist = [...(antes?.historico || []), { quando: agora, status: resultado.status, posicao: resultado.posicao, nosso_valor: resultado.nosso_valor, melhor_valor: resultado.melhor_valor }].slice(-50);
    const row: Record<string, unknown> = { coep: resultado.coep, posicao: resultado.posicao, participantes: resultado.participantes, nosso_valor: resultado.nosso_valor, melhor_valor: resultado.melhor_valor, detalhe: { titulo: envio.titulo, texto: envio.texto.slice(0, 20000), tabelas: envio.tabelas, quando: envio.quando }, historico: hist, acompanhando: true, visto_em: agora, atualizado_em: agora };
    if (resultado.status) row.status = resultado.status;
    if (!antes) row.objeto = envio.titulo;
    const r = await sb().from("cotacoes_sefaz").upsert(row, { onConflict: "coep" });
    setBusy(false);
    if (r.error) setErro(r.error.message); else setFeito("Informações da cotação salvas.");
  }

  return <Shell>
    <div className="page-head"><div><small>Cotação Eletrônica · SEFAZ-CE</small><h1>Trazer do S2GPR</h1><p>Confira o que o botão trouxe e salve no Falcão Work.</p></div>
      {mesmaAba && <button className="btn" onClick={() => window.history.back()}>← Voltar para o S2GPR</button>}</div>
    {envio === undefined ? <div className="loading"><LoaderCircle className="spin" /></div>
      : !envio ? <div className="empty"><AlertTriangle /><h3>Nada recebido</h3><p>Salve a página do S2GPR com Ctrl+S e envie o arquivo no painel de cotações, ou use o botão <b>“Enviar p/ Falcão Work”</b> na barra de favoritos.</p><Link className="btn" href="/cotacoes">Ir para o painel de cotações</Link></div>
      : feito ? <div className="card"><div className="notice ok"><CheckCircle2 /><div><b>{feito}</b>{mesmaAba ? "Volte para o S2GPR para enviar a próxima página, ou veja o painel." : "Pode fechar esta aba e continuar no S2GPR, ou ver o painel."}</div></div><div className="row" style={{ marginTop: 12 }}>{mesmaAba && <button className="btn primary" onClick={() => window.history.back()}>← Voltar para o S2GPR</button>}<Link className={mesmaAba ? "btn" : "btn primary"} href="/cotacoes">Abrir painel de cotações</Link></div></div>
      : envio.tipo === "lista" ? <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}><div><h2>{linhas.length} cotações nesta página</h2><p className="muted" style={{ margin: 0 }}>Lido às {envio.hora || dataHora(envio.quando)} • {envio.fornecedor}{envio.total ? ` • ${envio.total}` : ""}</p></div>
          <div className="row"><button className="btn small" onClick={() => setMarcadas(new Set(linhas.map(l => l.coep)))}>Marcar todas</button><button className="btn small" onClick={() => setMarcadas(new Set())}>Desmarcar</button></div></div>
        <p className="help">Já vêm marcadas as que vocês acompanham, as que têm proposta da Falcão e as que batem com as palavras de busca ({palavras.slice(0, 4).join(", ")}…).</p>
        <div className="todo" style={{ marginTop: 10 }}>{linhas.map(l => <label key={l.coep} className="todo-item" style={{ cursor: "pointer", alignItems: "flex-start" }}>
          <input type="checkbox" checked={marcadas.has(l.coep)} onChange={e => { const s = new Set(marcadas); if (e.target.checked) s.add(l.coep); else s.delete(l.coep); setMarcadas(s); }} style={{ width: 20, height: 20, marginTop: 2 }} />
          <div style={{ flex: 1 }}><b>{l.coep} — {l.objeto}</b><small>{l.promotor} • {l.entrega} • {l.status} • abertura {dataHora(l.abertura)}</small>
            <div className="row" style={{ gap: 6, marginTop: 4 }}>{existentes.has(l.coep) && <span className="pill info">Já acompanhada</span>}{/j[áa] elaborou/i.test(l.alerta || "") && <span className="pill ok">Proposta feita</span>}{/contraproposta/i.test(l.alerta || "") && <span className="pill bad">Contraproposta</span>}{/pend[êe]ncia/i.test(l.alerta || "") && <span className="pill bad">Pendência cadastral</span>}</div></div>
        </label>)}</div>
        {erro && <div className="notice bad" style={{ marginTop: 10 }}>{erro}</div>}
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 14 }}><button className="btn primary big" disabled={busy} onClick={salvarLista}>{busy ? <LoaderCircle className="spin" /> : <Save />} Salvar {marcadas.size} marcada{marcadas.size === 1 ? "" : "s"}</button></div>
      </div>
      : <div className="card">
        <h2>{envio.titulo || "Página do S2GPR"}</h2>
        {!resultado?.coep ? <div className="notice warn"><AlertTriangle /><div><b>Não achei o número da cotação nesta página.</b>Use o botão na lista de cotações, ou dentro de uma cotação aberta (Visualizar Publicação, Visualizar Proposta ou Ver Resultado).</div></div> : <>
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt>Cotação (COEP)</dt><dd>{resultado.coep}{existentes.has(resultado.coep) ? " — já acompanhada" : ""}</dd>
            {resultado.status && <><dt>Situação</dt><dd>{resultado.status}</dd></>}
            <dt>Posição da Falcão</dt><dd>{resultado.posicao ? <span className="pill ok" style={{ fontSize: 14 }}><Trophy /> {resultado.posicao}º lugar{resultado.participantes ? ` de ${resultado.participantes}` : ""}</span> : "não aparece nesta página"}</dd>
            {resultado.nosso_valor != null && <><dt>Valor da Falcão</dt><dd>{resultado.nosso_valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd></>}
            {resultado.melhor_valor != null && <><dt>Menor valor</dt><dd>{resultado.melhor_valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd></>}
          </dl>
          {!resultado.posicao && <p className="help">Se esta for a tela de resultado e a posição não apareceu, me avise. Dá para ajustar o leitor com essa página.</p>}
          {erro && <div className="notice bad" style={{ marginTop: 10 }}>{erro}</div>}
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 14 }}><button className="btn primary big" disabled={busy} onClick={salvarResultado}>{busy ? <LoaderCircle className="spin" /> : <Save />} Salvar na cotação {resultado.coep}</button></div>
        </>}
      </div>}
  </Shell>;
}
