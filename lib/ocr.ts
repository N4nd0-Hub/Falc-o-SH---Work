"use client";
// OCR (reconhecimento de texto em imagem) feito no próprio navegador com Tesseract,
// para editais e atestados escaneados. Não tem custo e não depende do servidor.

export type ProgressoOcr = { pagina: number; total: number; fase: string };
export type ResultadoOcr = { texto: string; linhas: string[]; paginas: number; paginasOcr: number; confianca: number; cancelado?: boolean };

type Scheduler = { addWorker: (w: unknown) => void; addJob: (a: "recognize", img: unknown) => Promise<{ data: { text: string; confidence: number } }>; terminate: () => Promise<void> };

let agendador: Promise<Scheduler> | null = null;

async function obterAgendador(aoBaixar?: (s: string) => void): Promise<Scheduler> {
  if (!agendador) {
    agendador = (async () => {
      const M = await import("tesseract.js") as unknown as Record<string, unknown> & { default?: Record<string, unknown> };
      const T = (typeof M.createWorker === "function" ? M : M.default) as unknown as typeof import("tesseract.js");
      aoBaixar?.("Preparando o leitor de imagens (só demora na primeira vez)…");
      const s = T.createScheduler() as unknown as Scheduler;
      const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
      const workers = await Promise.all(Array.from({ length: n }, () => T.createWorker("por", 1)));
      for (const w of workers) {
        await w.setParameters({ preserve_interword_spaces: "1", tessedit_pageseg_mode: (T.PSM?.AUTO ?? "3") as never });
        s.addWorker(w);
      }
      return s;
    })();
    agendador.catch(() => { agendador = null; });
  }
  return agendador;
}

/** Libera a memória do leitor (chame quando sair da tela). */
export async function encerrarOcr() { if (agendador) { const s = await agendador.catch(() => null); agendador = null; await s?.terminate(); } }

async function paginaParaImagem(page: { getViewport: (o: { scale: number }) => { width: number; height: number }; render: (o: unknown) => { promise: Promise<void> } }) {
  const base = page.getViewport({ scale: 1 });
  const escala = Math.min(5, Math.max(2, 3000 / base.width)); // ~350 dpi: lê bem até tabelas pequenas
  const vp = page.getViewport({ scale: escala });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
  // tons de cinza + contraste: ajuda em cópias apagadas ou amareladas
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const c = Math.max(0, Math.min(255, (g - 128) * 1.35 + 140));
    d[i] = d[i + 1] = d[i + 2] = c;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Lê um PDF: páginas com texto são lidas direto; páginas que são só imagem passam pelo OCR.
 * @param somente  números das páginas (1, 2, …) que precisam de OCR; se omitido, o próprio leitor descobre.
 */
export async function lerPdfComOcr(dados: Uint8Array | ArrayBuffer, opts: { somente?: number[]; maxPaginas?: number; onProgress?: (p: ProgressoOcr) => void; signal?: AbortSignal } = {}): Promise<ResultadoOcr> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const doc = await pdfjs.getDocument({ data: dados instanceof Uint8Array ? dados.slice() : new Uint8Array(dados) }).promise;
  const max = Math.min(doc.numPages, opts.maxPaginas ?? 150);
  const textos: string[] = new Array(max).fill("");
  const pendentes: number[] = [];
  let somaConf = 0, nConf = 0, cancelado = false;
  try {
    for (let p = 1; p <= max; p++) {
      if (opts.somente && !opts.somente.includes(p)) {
        const page = await doc.getPage(p);
        const c = await page.getTextContent();
        textos[p - 1] = (c.items as { str?: string }[]).map(i => i.str || "").join(" ");
        continue;
      }
      if (!opts.somente) {
        const page = await doc.getPage(p);
        const c = await page.getTextContent();
        const t = (c.items as { str?: string }[]).map(i => i.str || "").join(" ");
        if (t.replace(/\s+/g, "").length >= 80) { textos[p - 1] = t; continue; }
      }
      pendentes.push(p);
    }
    if (pendentes.length) {
      opts.onProgress?.({ pagina: 0, total: pendentes.length, fase: "Preparando o leitor de imagens…" });
      const s = await obterAgendador(f => opts.onProgress?.({ pagina: 0, total: pendentes.length, fase: f }));
      let feitas = 0;
      // processa em pequenos lotes para não estourar a memória com páginas grandes
      const lote = 2;
      for (let i = 0; i < pendentes.length; i += lote) {
        if (opts.signal?.aborted) { cancelado = true; break; }
        const grupo = pendentes.slice(i, i + lote);
        await Promise.all(grupo.map(async p => {
          const page = await doc.getPage(p);
          const canvas = await paginaParaImagem(page as never);
          const r = await s.addJob("recognize", canvas);
          textos[p - 1] = r.data.text;
          somaConf += r.data.confidence; nConf++;
          canvas.width = canvas.height = 0;
          feitas++;
          opts.onProgress?.({ pagina: feitas, total: pendentes.length, fase: `Lendo página escaneada ${feitas} de ${pendentes.length}…` });
        }));
      }
    }
  } finally { await doc.destroy(); }
  const texto = textos.join("\n");
  return { texto, linhas: texto.split(/\n+/).map(l => l.trim()).filter(Boolean), paginas: doc.numPages, paginasOcr: nConf, confianca: nConf ? Math.round(somaConf / nConf) : 100, cancelado };
}

/** Baixa um arquivo do edital (pelo nosso servidor) e, se for ZIP, tira o PDF de dentro. */
export async function baixarArquivoEdital(url: string, interno?: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Não consegui baixar o arquivo (${r.status})`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (!interno) return bytes;
  const { unzipSync } = await import("fflate");
  const dentro = unzipSync(bytes, { filter: f => f.name === interno });
  if (!dentro[interno]) throw new Error("PDF não encontrado dentro do ZIP");
  return dentro[interno];
}

/** Lê uma foto/imagem (JPG, PNG) com OCR — útil quando o edital veio fotografado. */
export async function lerImagemComOcr(file: File, onProgress?: (p: ProgressoOcr) => void): Promise<ResultadoOcr> {
  onProgress?.({ pagina: 0, total: 1, fase: "Preparando o leitor de imagens…" });
  const s = await obterAgendador(f => onProgress?.({ pagina: 0, total: 1, fase: f }));
  const r = await s.addJob("recognize", file);
  onProgress?.({ pagina: 1, total: 1, fase: "Imagem lida." });
  const texto = r.data.text;
  return { texto, linhas: texto.split(/\n+/).map(l => l.trim()).filter(Boolean), paginas: 1, paginasOcr: 1, confianca: Math.round(r.data.confidence) };
}

/** Desenhos de projeto não valem o OCR (são plantas, não texto). */
export const ehDesenho = (t: string) => /projeto de engenharia|planta|prancha|pe[çc]as? t[ée]cnicas|desenho|croqui|\.dwg|levantamento topogr|relat[óo]rio fotogr|fotos?\b/i.test(t);
