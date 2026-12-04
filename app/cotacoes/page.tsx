"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Clock, Upload, Copy, ExternalLink, LoaderCircle, MousePointerClick, Trash2, Trophy } from "lucide-react";
import { Shell } from "@/components/Sidebar";
import { sb } from "@/lib/supabase";
import { codigoBotao, lerArquivoS2gpr, type Cotacao } from "@/lib/sefaz";
import { brl, dataHora } from "@/lib/dados";

const S2GPR = "https://s2gpr.sefaz.ce.gov.br/cotacao-web/paginas/proposta/PropostaList.seam";

function falta(alvo: string | null, agora: number) {
  if (!alvo) return null;
  const ms = new Date(alvo).getTime() - agora;
  if (ms <= 0) return { texto: "já passou", cor: "gray", ms };
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  const texto = d > 0 ? `${d} dia${d > 1 ? "s" : ""} e ${h}h` : h > 0 ? `${h}h ${mm}min` : `${mm} min`;
  return { texto, cor: ms < 86400000 ? "bad" : ms < 3 * 86400000 ? "warn" : "ok", ms };
}

/** O que a Falcão precisa saber agora sobre a cotação */
function fase(c: Cotacao, agora: number) {
  const ini = c.acolhimento ? new Date(c.acolhimento).getTime() : null, fim = c.abertura ? new Date(c.abertura).getTime() : null;
  if (ini && agora < ini) return { titulo: "Propostas abrem em", alvo: c.acolhimento, aberta: false };
  if (fim && agora < fim) return { titulo: "Prazo p/ enviar proposta termina em", alvo: c.abertura, aberta: true };
  return { titulo: "Propostas já abertas (resultado)", alvo: null, aberta: false };
}

type Nav = "firefox" | "opera" | "edge" | "chrome" | "outro";
function qualNavegador(): Nav {
  const u = navigator.userAgent;
  if (/Firefox\//.test(u)) return "firefox";
  if (/OPR\/|Opera/.test(u)) return "opera";
  if (/Edg\//.test(u)) return "edge";
  if (/Chrome\//.test(u)) return "chrome";
  return "outro";
}
const NOME_NAV: Record<Nav, string> = { firefox: "Mozilla Firefox", opera: "Opera / Opera GX", edge: "Microsoft Edge", chrome: "Google Chrome", outro: "seu navegador" };
const MOSTRAR_BARRA: Record<Nav, string> = {
  firefox: "Se a barra de favoritos não aparece embaixo do endereço, aperte Ctrl+Shift+B.",
  opera: "Se a barra de favoritos não aparece, abra o menu do Opera → Favoritos → “Mostrar barra de favoritos” (ou Ctrl+Shift+B).",
  edge: "Se a barra de favoritos não aparece, aperte Ctrl+Shift+B.",
  chrome: "Se a barra de favoritos não aparece, aperte Ctrl+Shift+B.",
  outro: "Deixe a barra de favoritos visível (geralmente Ctrl+Shift+B).",
};
const MANUAL: Record<Nav, string> = {
  firefox: "Se arrastar não funcionar: clique em “Copiar código”. Depois clique com o botão direito na barra de favoritos → “Adicionar favorito…”. Em Nome escreva “Enviar p/ Falcão Work”, em URL cole o código (Ctrl+V) e clique em Salvar.",
  opera: "Se arrastar não funcionar: clique em “Copiar código”, depois crie um favorito novo (Ctrl+D, editar), dê o nome “Enviar p/ Falcão Work” e cole o código no lugar do endereço.",
  edge: "Se arrastar não funcionar: clique em “Copiar código”, clique com o botão direito na barra de favoritos → “Adicionar página”, dê o nome “Enviar p/ Falcão Work” e cole o código na URL.",
  chrome: "Se arrastar não funcionar: clique em “Copiar código”, clique com o botão direito na barra de favoritos → “Adicionar página…”, dê o nome “Enviar p/ Falcão Work” e cole o código na URL.",
  outro: "Se arrastar não funcionar: clique em “Copiar código”, crie um favorito novo com o nome “Enviar p/ Falcão Work” e cole o código no lugar do endereço.",
};
const POPUP: Record<Nav, string> = {
  firefox: "Se o Firefox bloquear a janela nova, o Falcão Work abre na própria aba; depois de salvar, clique em “Voltar para o S2GPR”.",
  opera: "Se o Opera bloquear a janela nova, o Falcão Work abre na própria aba; depois de salvar, clique em “Voltar para o S2GPR”.",
  edge: "Se o Edge bloquear a janela nova, o Falcão Work abre na própria aba; depois de salvar, clique em “Voltar para o S2GPR”.",
  chrome: "Se o Chrome bloquear a janela nova, o Falcão Work abre na própria aba; depois de salvar, clique em “Voltar para o S2GPR”.",
  outro: "Se o navegador bloquear a janela nova, o Falcão Work abre na própria aba; depois de salvar, clique em “Voltar para o S2GPR”.",
};

function significadoAlerta(a: string | null) {
  if (!a) return null;
  if (/j[áa] elaborou/i.test(a)) return { cor: "ok", texto: "Proposta da Falcão enviada" };
  if (/n[ãa]o elaborou/i.test(a)) return { cor: "warn", texto: "Ainda sem proposta da Falcão" };
  if (/contraproposta/i.test(a)) return { cor: "bad", texto: "Pediram contraproposta" };
  if (/pend[êe]ncia/i.test(a)) return { cor: "bad", texto: "Pendência cadastral" };
  return { cor: "info", texto: a };
}

export default function Cotacoes() {
  const [lista, setLista] = useState<Cotacao[] | null>(null);
  const [filtro, setFiltro] = useState<"acomp" | "todas" | "encerradas">("acomp");
  const [agora, setAgora] = useState(Date.now());
  const [copiado, setCopiado] = useState(false), [mostrarBotao, setMostrarBotao] = useState(false);
  const botao = useRef<HTMLAnchorElement>(null);
  const [nav, setNav] = useState<Nav>("outro");
  useEffect(() => setNav(qualNavegador()), []);

  const carregar = () => sb().from("cotacoes_sefaz").select("*").order("abertura", { ascending: true }).then(({ data }) => setLista((data || []) as Cotacao[]));
  useEffect(() => { carregar(); const t = setInterval(() => setAgora(Date.now()), 30000); return () => clearInterval(t); }, []);
  
  // o React bloqueia href="javascript:", por isso colocamos o link direto no elemento
  useEffect(() => { botao.current?.setAttribute("href", codigoBotao(window.location.origin)); }, [mostrarBotao]);

  const visiveis = useMemo(() => (lista || []).filter(c => {
    const acabou = c.abertura ? new Date(c.abertura).getTime() < agora - 7 * 86400000 : false;
    return filtro === "todas" ? true : filtro === "encerradas" ? acabou : c.acompanhando && !acabou;
  }), [lista, filtro, agora]);

  async function alterar(c: Cotacao, mud: Partial<Cotacao>) {
    setLista(l => (l || []).map(x => x.coep === c.coep ? { ...x, ...mud } : x));
    await sb().from("cotacoes_sefaz").update({ ...mud, atualizado_em: new Date().toISOString() }).eq("coep", c.coep);
  }
  async function remover(c: Cotacao) {
    if (!confirm(`Tirar a cotação ${c.coep} do Falcão Work? (Não mexe em nada no S2GPR.)`)) return;
    setLista(l => (l || []).filter(x => x.coep !== c.coep));
    await sb().from("cotacoes_sefaz").delete().eq("coep", c.coep);
  }
  const [lendo, setLendo] = useState(false), [erroArq, setErroArq] = useState("");
  async function enviarArquivo(f: File | undefined) {
    if (!f) return;
    setLendo(true); setErroArq("");
    try {
      const e = await lerArquivoS2gpr(f);
      if (e.tipo === "lista" && !e.linhas.length) throw new Error("Esse arquivo não tem a lista de cotações. Clique em Pesquisar no S2GPR antes de salvar.");
      sessionStorage.setItem("fsw_s2gpr", JSON.stringify(e));
      window.location.href = "/cotacoes/importar";
    } catch (err) { setErroArq(err instanceof Error ? err.message : "Não consegui ler esse arquivo."); setLendo(false); }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(codigoBotao(window.location.origin)); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch { alert("Não consegui copiar. Arraste o botão preto para a barra de favoritos."); }
  }

  return <Shell>
    <div className="page-head"><div><small>Cotação Eletrônica · SEFAZ-CE (S2GPR)</small><h1>Cotações SEFAZ</h1><p>Prazos, situação e posição da Falcão nas cotações do S2GPR.</p></div>
      <div className="row"><a className="btn primary" href={S2GPR} target="_blank" rel="noreferrer"><ExternalLink /> Abrir S2GPR</a><button className="btn" onClick={() => setMostrarBotao(!mostrarBotao)}><Bookmark /> {mostrarBotao ? "Esconder" : "Instalar"} o botão</button></div></div>

    <div className="card" style={{ marginBottom: 16 }}>
      <h2>Trazer cotações do S2GPR</h2>
      <p className="muted" style={{ margin: "4px 0 10px" }}>No S2GPR, filtre e clique em <b>Pesquisar</b>. Com a lista na tela, aperte <b>Ctrl+S</b> e salve a página. Depois envie o arquivo aqui (o que termina em <b>.htm</b>). Cada arquivo traz as 10 cotações daquela página.</p>
      <label className="btn primary big" style={{ cursor: "pointer" }}>{lendo ? <LoaderCircle className="spin" /> : <Upload />} Enviar página salva do S2GPR
        <input type="file" accept=".htm,.html,text/html" style={{ display: "none" }} onChange={e => { enviarArquivo(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {erroArq && <div className="notice bad" style={{ marginTop: 10 }}>{erroArq}</div>}
    </div>

    {mostrarBotao && <div className="card" style={{ marginBottom: 16 }}>
      <h2>Opção mais rápida: botão nos favoritos</h2>
      <div className="row" style={{ gap: 6, marginBottom: 6 }}><span className="pill info">Instruções para: {NOME_NAV[nav]}</span>
        <select value={nav} onChange={e => setNav(e.target.value as Nav)} style={{ padding: "4px 8px", borderRadius: 8 }}>{(Object.keys(NOME_NAV) as Nav[]).map(k => <option key={k} value={k}>{k === "outro" ? "Outro navegador" : NOME_NAV[k]}</option>)}</select></div>
      <p className="muted">O S2GPR exige o login da empresa, então o Falcão Work não entra lá sozinho. Em vez disso, você usa um botão na barra de favoritos: com o S2GPR aberto e logado, um clique manda a tela para cá. Sua senha nunca passa pelo Falcão Work.</p>
      <ol className="steps-list">
        <li><b>Instale o botão (só uma vez).</b> <span className="pill warn">Botão atualizado em 04/12, 16h30: se você instalou antes disso, apague o favorito antigo e arraste este de novo.</span><br /> Arraste o botão preto abaixo até a barra de favoritos do navegador. {MOSTRAR_BARRA[nav]}
          <div className="row" style={{ margin: "10px 0" }}>
            <a ref={botao} className="btn primary big" onClick={e => { e.preventDefault(); alert("Não clique aqui: arraste este botão para a barra de favoritos."); }}><MousePointerClick /> Enviar p/ Falcão Work</a>
            <button className="btn" onClick={copiar}><Copy /> {copiado ? "Copiado!" : "Copiar código"}</button>
          </div>
          <small className="help">{MANUAL[nav]}</small></li>
        <li><b>Entre no S2GPR</b> com o login da empresa e abra a lista de cotações. Use os filtros de lá (por exemplo Natureza “Obras e instalações”, situação “Recebendo propostas”, ou “só as que participo”) e clique em Pesquisar.</li>
        <li><b>Clique no favorito.</b> Abre uma aba do Falcão Work com as 10 cotações da página. Marque as que interessam e salve. Para a próxima página do S2GPR, avance lá e clique de novo.<br /><small className="help">{POPUP[nav]}</small></li>
        <li><b>Em outro computador ou navegador</b> (ex.: o Firefox do seu pai), entre no Falcão Work por lá e repita o passo 1. Cada navegador precisa do botão instalado uma vez.</li>
        <li><b>Posição da Falcão:</b> dentro de uma cotação, abra “Ver Resultado” (ou “Visualizar Proposta”) e clique no favorito. O Falcão Work lê a classificação e guarda o histórico.</li>
      </ol>
    </div>}

    <div className="seg-tabs">
      {([["acomp", "Acompanhando"], ["todas", "Todas"], ["encerradas", "Encerradas"]] as const).map(([k, n]) => <button key={k} className={filtro === k ? "active" : ""} onClick={() => setFiltro(k)}>{n}</button>)}
    </div>

    {!lista ? <div className="loading"><LoaderCircle className="spin" /></div>
      : !visiveis.length ? <div className="empty"><Clock /><h3>{lista.length ? "Nada neste filtro" : "Nenhuma cotação ainda"}</h3><p>{lista.length ? "Troque o filtro acima." : "Instale o botão e envie a lista do S2GPR para começar."}</p></div>
      : <div className="lic-list">{visiveis.map(c => {
        const f = fase(c, agora), t = falta(f.alvo, agora), al = significadoAlerta(c.alerta);
        const semProposta = f.aberta && al?.cor === "warn";
        return <div key={c.coep} className="lic-card" style={semProposta && t?.cor === "bad" ? { borderColor: "#c62828" } : undefined}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <small className="muted">COEP {c.coep}{c.viproc ? ` • VIPROC ${c.viproc}` : ""}{c.tipo_aquisicao ? ` • ${c.tipo_aquisicao}` : ""}</small>
              <h3 style={{ margin: "2px 0 6px" }}>{c.objeto || "(sem descrição)"}</h3>
              <small>{c.promotor}{c.entrega ? ` • entrega: ${c.entrega}` : ""}</small>
            </div>
            <div style={{ textAlign: "right", minWidth: 170 }}>
              <small className="muted">{f.titulo}</small>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{t ? <span className={`pill ${t.cor}`} style={{ fontSize: 15 }}><Clock /> {t.texto}</span> : "—"}</div>
            </div>
          </div>
          <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            {c.status && <span className="pill gray">{c.status}</span>}
            {al && <span className={`pill ${al.cor}`}>{al.texto}</span>}
            {c.posicao ? <span className="pill ok"><Trophy /> {c.posicao}º lugar{c.participantes ? ` de ${c.participantes}` : ""}</span> : null}
            {c.nosso_valor != null && <span className="pill info">Nosso valor {brl(c.nosso_valor)}</span>}
            {c.melhor_valor != null && c.melhor_valor !== c.nosso_valor && <span className="pill warn">Menor valor {brl(c.melhor_valor)}</span>}
          </div>
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt>Recebe propostas</dt><dd>{dataHora(c.acolhimento)} até {dataHora(c.abertura)}</dd>
            <dt>Última leitura</dt><dd>{dataHora(c.visto_em)}{c.historico?.length > 1 ? ` • ${c.historico.length} registros no histórico` : ""}</dd>
          </dl>
          {c.historico?.length > 1 && <details style={{ marginTop: 6 }}><summary className="muted" style={{ cursor: "pointer" }}>Ver histórico</summary>
            <ul className="muted" style={{ margin: "6px 0 0", paddingLeft: 18 }}>{[...c.historico].reverse().map((h, i) => <li key={i}>{dataHora(h.quando)}: {[h.status, h.alerta, h.posicao ? `${h.posicao}º lugar` : null, h.nosso_valor != null ? `nosso ${brl(h.nosso_valor)}` : null].filter(Boolean).join(" • ")}</li>)}</ul></details>}
          <textarea placeholder="Anotações (ex.: visita técnica, quem está orçando, dúvidas)…" defaultValue={c.notas || ""} onBlur={e => e.target.value !== (c.notas || "") && alterar(c, { notas: e.target.value })} rows={2} style={{ width: "100%", marginTop: 10 }} />
          <div className="row" style={{ justifyContent: "space-between", marginTop: 8 }}>
            <label className="row" style={{ gap: 6, cursor: "pointer" }}><input type="checkbox" checked={c.acompanhando} onChange={e => alterar(c, { acompanhando: e.target.checked })} /> Acompanhando</label>
            <div className="row"><a className="btn small" href={S2GPR} target="_blank" rel="noreferrer"><ExternalLink /> S2GPR</a><button className="btn small" onClick={() => remover(c)} title="Tirar do Falcão Work"><Trash2 /></button></div>
          </div>
        </div>;
      })}</div>}
  </Shell>;
}
