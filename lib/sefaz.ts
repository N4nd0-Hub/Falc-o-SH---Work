// Integração com a Cotação Eletrônica do S2GPR (SEFAZ-CE).
// O S2GPR exige login, então quem lê a página é o próprio navegador da pessoa (já logada),
// através de um favorito ("botão") que envia o conteúdo para o Falcão Work.

/** Código do botão (bookmarklet). Roda DENTRO da página do S2GPR e abre o Falcão Work com os dados. */
export function codigoBotao(site: string) {
  const fonte = `(function(){
var S=${JSON.stringify(site)};
if(location.hostname.indexOf('s2gpr.sefaz.ce.gov.br')<0){alert('Use este botão dentro do site do S2GPR (Cotação Eletrônica).');return;}
function limpa(s){return (s||'').replace(/\\s+/g,' ').trim();}
function txt(e){if(!e)return '';var c=e.cloneNode(true);[].forEach.call(c.querySelectorAll('script,.rich-tool-tip'),function(x){x.remove();});return limpa(c.textContent);}
var d={v:2,url:location.href,quando:new Date().toISOString(),fornecedor:limpa((document.querySelector('.lotacao')||{}).textContent),hora:limpa((document.getElementById('formRelogio:dataHora')||{}).textContent)};
var t=document.getElementById('formularioDeCrud:pagedDataTable');
if(t&&t.tBodies[0]){d.tipo='lista';d.linhas=[].map.call(t.tBodies[0].rows,function(r){var c=r.cells,tip=c[5]&&c[5].querySelector('[id$=content]'),img=c[2]&&c[2].querySelector('img');return{coep:txt(c[1]),alerta:img?img.title:'',status:txt(c[3]),viproc:txt(c[4]),objeto:tip?limpa(tip.textContent):txt(c[5]),promotor:txt(c[6]),tipo:txt(c[7]),datas:txt(c[8])};}).filter(function(x){return x.coep;});
d.total=limpa((document.getElementById('formularioDeCrud:outputNumeracaoInferior')||{}).textContent);}
else{d.tipo='pagina';var m=document.querySelector('.conteudoCentral')||document.body;d.titulo=limpa((document.querySelector('.breadcrumb')||{}).textContent)||document.title;d.texto=m.innerText.slice(0,40000);
d.tabelas=[].map.call(m.querySelectorAll('table'),function(tb){return [].map.call(tb.rows,function(r){return [].map.call(r.cells,function(c){return limpa(c.innerText);});}).filter(function(r){return r.join('').length;});}).filter(function(x){return x.length>1&&x.length<400;}).slice(0,20);}
var U=S+'/cotacoes/importar#'+encodeURIComponent(JSON.stringify(d)),w=null;
try{w=window.open(U,'_blank');}catch(e){}
if(!w)location.href=U;
})();`;
  return "javascript:" + encodeURIComponent(fonte.replace(/\n/g, ""));
}

export type LinhaLista = { coep: string; alerta: string; status: string; viproc: string; objeto: string; promotor: string; tipo: string; datas: string };
export type Envio =
  | { v: number; tipo: "lista"; url: string; quando: string; fornecedor: string; hora: string; linhas: LinhaLista[]; total?: string }
  | { v: number; tipo: "pagina"; url: string; quando: string; fornecedor: string; hora: string; titulo: string; texto: string; tabelas: string[][][] };

/** "04/12/2026 12:00" (horário de Fortaleza) → ISO com fuso */
export function dataFortaleza(s: string | undefined | null): string | null {
  const m = /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/.exec(s || "");
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00-03:00` : null;
}

export type Cotacao = {
  coep: string; status: string | null; alerta: string | null; viproc: string | null; objeto: string | null; promotor: string | null; termo: string | null;
  entrega: string | null; tipo_aquisicao: string | null; acolhimento: string | null; abertura: string | null; acompanhando: boolean; notas: string | null;
  posicao: number | null; participantes: number | null; nosso_valor: number | null; melhor_valor: number | null; detalhe: unknown;
  historico: { quando: string; status?: string | null; posicao?: number | null; nosso_valor?: number | null; melhor_valor?: number | null; alerta?: string | null }[];
  visto_em: string; criado_em: string; atualizado_em: string;
};

export function linhaParaCotacao(l: LinhaLista) {
  // "20260032 - COMPANHIA ... - Pecém(São Gonçalo do Amarante)"
  const partes = l.promotor.split(" - ");
  const termo = /^\d{6,}$/.test(partes[0]?.trim() || "") ? partes.shift()!.trim() : null;
  const entrega = partes.length > 1 ? partes.pop()!.trim() : null;
  const promotor = partes.join(" - ").trim() || l.promotor;
  const [ini, fim] = l.datas.split(/\s+-\s+/);
  return { coep: l.coep, status: l.status || null, alerta: l.alerta || null, viproc: l.viproc || null, objeto: l.objeto || null, promotor, termo, entrega, tipo_aquisicao: l.tipo || null, acolhimento: dataFortaleza(ini), abertura: dataFortaleza(fim) };
}

const dinheiro = (s: string) => { const m = /R?\$?\s*(\d{1,3}(?:\.\d{3})*,\d{2})/.exec(s); return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : null; };

/** Lê uma tela de detalhe/resultado: procura o número da COEP e, se houver classificação, a posição da Falcão. */
export function lerPagina(e: Extract<Envio, { tipo: "pagina" }>, nomeEmpresa = "FALCAO") {
  const coep = /\b(20\d{2}\/\d{3,6})\b/.exec(e.texto)?.[1] || null;
  const alvo = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().includes(nomeEmpresa);
  let posicao: number | null = null, participantes: number | null = null, nosso: number | null = null, melhor: number | null = null;
  for (const tb of e.tabelas) {
    const cab = tb[0].join(" ").toLowerCase();
    const temValor = tb.some(r => r.some(c => dinheiro(c) != null));
    const temFornecedor = /fornecedor|empresa|licitante|raz[ãa]o/.test(cab);
    if (!temValor || !(temFornecedor || /classifica|posi[çc][ãa]o|ordem|lance|proposta|valor/.test(cab))) continue;
    const linhas = tb.slice(1).filter(r => r.some(c => dinheiro(c) != null));
    if (!linhas.length) continue;
    const i = linhas.findIndex(r => r.some(alvo));
    // posição: número na 1ª coluna, ou a ordem da linha
    const valores = linhas.map(r => r.map(dinheiro).filter((x): x is number => x != null).pop() ?? null);
    const validos = valores.filter((x): x is number => x != null);
    if (validos.length) melhor = Math.min(...validos);
    participantes = linhas.length;
    if (i >= 0) {
      const n = Number(/^\s*(\d{1,3})[ºª°.]?\s*$/.exec(linhas[i][0])?.[1]);
      nosso = valores[i];
      posicao = Number.isFinite(n) && n > 0 ? n : (nosso != null ? validos.filter(v => v < nosso!).length + 1 : i + 1);
    }
    break;
  }
  const status = /Status:?\s*(Publicada|Recebendo propostas|Em negocia[çc][ãa]o|Finalizada|Deserta|Fracassada|Cancelada)/i.exec(e.texto)?.[1] || null;
  return { coep, posicao, participantes, nosso_valor: nosso, melhor_valor: melhor, status };
}

/** Lê uma página do S2GPR salva com Ctrl+S (arquivo .htm/.html) e devolve o mesmo formato do botão. */
export async function lerArquivoS2gpr(arquivo: File): Promise<Envio> {
  const bytes = await arquivo.arrayBuffer();
  let html = new TextDecoder("utf-8").decode(bytes);
  if (html.includes("�")) html = new TextDecoder("windows-1252").decode(bytes);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const limpa = (s: string | null | undefined) => (s || "").replace(/\s+/g, " ").trim();
  const txt = (e: Element | null | undefined) => {
    if (!e) return "";
    const c = e.cloneNode(true) as Element;
    c.querySelectorAll("script,.rich-tool-tip").forEach(x => x.remove());
    return limpa(c.textContent);
  };
  const base = { v: 2, url: "arquivo:" + arquivo.name, quando: new Date(arquivo.lastModified || Date.now()).toISOString(), fornecedor: limpa(doc.querySelector(".lotacao")?.textContent), hora: limpa(doc.getElementById("formRelogio:dataHora")?.textContent) };
  const t = doc.getElementById("formularioDeCrud:pagedDataTable") as HTMLTableElement | null;
  if (t?.tBodies[0]) {
    const linhas = Array.from(t.tBodies[0].rows).map(r => {
      const c = r.cells, tip = c[5]?.querySelector("[id$=content]"), img = c[2]?.querySelector("img");
      return { coep: txt(c[1]), alerta: img?.getAttribute("title") || "", status: txt(c[3]), viproc: txt(c[4]), objeto: tip ? limpa(tip.textContent) : txt(c[5]), promotor: txt(c[6]), tipo: txt(c[7]), datas: txt(c[8]) };
    }).filter(x => x.coep);
    return { ...base, tipo: "lista", linhas, total: limpa(doc.getElementById("formularioDeCrud:outputNumeracaoInferior")?.textContent) };
  }
  const m = doc.querySelector(".conteudoCentral") || doc.body;
  const tabelas = Array.from(m.querySelectorAll("table")).map(tb => Array.from(tb.rows).map(r => Array.from(r.cells).map(c => limpa(c.textContent))).filter(r => r.join("").length)).filter(x => x.length > 1 && x.length < 400).slice(0, 20);
  return { ...base, tipo: "pagina", titulo: limpa(doc.querySelector(".breadcrumb")?.textContent) || doc.title, texto: limpa(m.textContent).slice(0, 40000), tabelas };
}
