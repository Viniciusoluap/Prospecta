import { useCallback, useEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bytesBase64 } from "@/lib/juridico-arquivos";
import { guardarSenha, listarCertificados, recuperarSenha, type CertificadoSalvo } from "@/lib/certificados-digitais";
import { layoutDaMarca, linhasDaMarca } from "@/lib/marca-assinatura";
import {
  ESCALA_ASSINADOR, MSG_CERTIFICADO_REMOVIDO, MSG_SENHA_ESQUECIDA, assinarNoAssinador, caixaInicial, centralizarEm, conferirAntesDeAssinar,
  escalaDaCaixaNaTela, lerPdfParaAssinar, levarParaPagina, limitarEscala, marcaDaSenhaSalva, nomeAssinado, selecaoAposAtualizar, paginaDoAtalho, posicionarCaixa, redimensionar, situacaoCertificado, validarArquivoPdf,
  type CaixaNaTela, type PaginaPdf,
} from "@/lib/assinador";
GlobalWorkerOptions.workerSrc = workerUrl;

const base64Bytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const data = (v: string) => new Date(v).toLocaleDateString("pt-BR");

function baixar(bytes: Uint8Array, nome: string) {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url; link.download = nome; document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Assinador (EPIC-032 S-1): escolhe um PDF do aparelho, um certificado A1 guardado neste navegador, posiciona a marca e
 * baixa o PDF assinado. O PDF, a senha e a chave privada não saem do navegador; ao servidor vai só o certificado público
 * (montagem da cadeia ICP-Brasil, a mesma do contrato).
 */
export default function AssinadorJuridico({ owner, irParaCertificados }: { owner: number; irParaCertificados: () => void }) {
  const cadeia = trpc.juridico.montarCadeia.useMutation();
  const [certificados, setCertificados] = useState<CertificadoSalvo[]>([]);
  const [selecionado, setSelecionado] = useState("");
  const [senha, setSenha] = useState("");
  const [lembrada, setLembrada] = useState(false);
  const [arquivo, setArquivo] = useState<{ nome: string; bytes: Uint8Array; assinaturas: number } | null>(null);
  const [paginas, setPaginas] = useState<PaginaPdf[]>([]);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [indice, setIndice] = useState(0);
  const [caixa, setCaixa] = useState<CaixaNaTela | null>(null);
  const [tamanhoTela, setTamanhoTela] = useState<{ width: number; height: number }>();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null), area = useRef<HTMLDivElement>(null), entrada = useRef<HTMLInputElement>(null);
  const arraste = useRef<{ dx: number; dy: number } | null>(null);
  const caixaRef = useRef(caixa); caixaRef.current = caixa;
  const selecionadoRef = useRef(selecionado); selecionadoRef.current = selecionado;

  const cert = certificados.find(c => c.id === selecionado);
  const situacao = cert ? situacaoCertificado(cert) : null;
  const pagina = paginas[indice];

  /** Relê os certificados deste navegador (outra aba pode ter removido, trocado ou esquecido a senha), mantendo a seleção. */
  const atualizarLista = useCallback(async () => {
    const rows = await listarCertificados(owner);
    setCertificados(rows);
    const nova = selecaoAposAtualizar(rows, selecionadoRef.current);
    setSelecionado(nova.id);
    if (nova.removido) setErro(MSG_CERTIFICADO_REMOVIDO);
    return rows;
  }, [owner]);
  useEffect(() => {
    selecionadoRef.current = "";
    void atualizarLista().catch(e => setErro(e instanceof Error ? e.message : "Não foi possível ler os certificados deste navegador."));
  }, [atualizarLista]);
  // A aba voltou a ficar visível ou ganhou foco: relê a lista (o certificado pode ter sido removido em outra aba).
  useEffect(() => {
    const reler = () => { if (document.visibilityState === "visible") void atualizarLista().catch(() => { /* a próxima assinatura relê de novo */ }); };
    document.addEventListener("visibilitychange", reler); window.addEventListener("focus", reler);
    return () => { document.removeEventListener("visibilitychange", reler); window.removeEventListener("focus", reler); };
  }, [atualizarLista]);
  // Senha salva neste aparelho: usada sem perguntar. Fica só na memória desta tela. Só é relida quando muda o certificado
  // ou a senha salva dele (guardada de novo / esquecida em outra aba) — reler a lista não apaga o que foi digitado aqui.
  const marcaSenha = marcaDaSenhaSalva(cert);
  useEffect(() => {
    let ativa = true; setSenha(""); setLembrada(false);
    if (cert) void recuperarSenha(cert).then(s => { if (ativa && s) { setSenha(s); setLembrada(true); } });
    return () => { ativa = false; };
  }, [selecionado, marcaSenha]);
  // Prévia: o pdf.js desenha a página já girada pelo /Rotate, como em qualquer leitor.
  useEffect(() => {
    setPdf(undefined); if (!arquivo) return;
    let cancelado = false; const task = getDocument({ data: arquivo.bytes.slice(), enableXfa: false });
    task.promise.then(p => { if (!cancelado) setPdf(p); }).catch(() => { if (!cancelado) setErro("Não foi possível exibir este PDF."); });
    return () => { cancelado = true; void task.destroy(); };
  }, [arquivo]);
  // Girar o iPad ou redimensionar a janela: a prévia é refeita na largura nova (a marca é guardada em pontos da página e
  // desenhada em %, então continua no mesmo lugar do documento).
  const [larguraDisponivel, setLarguraDisponivel] = useState(0);
  useEffect(() => {
    const medir = () => setLarguraDisponivel(window.innerWidth * 10000 + window.innerHeight);
    window.addEventListener("resize", medir); window.addEventListener("orientationchange", medir);
    return () => { window.removeEventListener("resize", medir); window.removeEventListener("orientationchange", medir); };
  }, []);
  useEffect(() => {
    if (!pdf || !pagina || !canvas.current || !area.current) return;
    let cancelado = false; let render: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | undefined;
    void pdf.getPage(indice + 1).then(async page => {
      if (cancelado) return;
      const base = page.getViewport({ scale: 1 });
      const largura = area.current?.parentElement?.clientWidth || 600;
      const scale = Math.min(1.5, largura / base.width, (window.innerHeight * 0.6) / base.height);
      const v = page.getViewport({ scale });
      setTamanhoTela({ width: v.width, height: v.height });
      const c = canvas.current!; c.width = Math.round(v.width * 2); c.height = Math.round(v.height * 2);
      render = page.render({ canvas: c, viewport: v, transform: [2, 0, 0, 2, 0, 0] }); await render.promise;
    }).catch(e => { if (!cancelado && e?.name !== "RenderingCancelledException") setErro("Não foi possível mostrar esta página."); });
    return () => { cancelado = true; render?.cancel(); };
  }, [pdf, indice, pagina, larguraDisponivel]);

  async function escolherArquivo(file: File | undefined) {
    setErro(""); setArquivo(null); setPaginas([]); setCaixa(null);
    if (!file) return;
    const problema = validarArquivoPdf(file);
    if (problema) { setErro(problema); if (entrada.current) entrada.current.value = ""; return; }
    setOcupado(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const lidas = await lerPdfParaAssinar(bytes);
      // abre na última página; se a marca não couber nela (página minúscula), na última em que couber
      let ultima = paginaDoAtalho("ultima", lidas.length);
      let inicial: ReturnType<typeof caixaInicial> | undefined;
      for (let i = ultima; i >= 0 && !inicial; i--) { try { inicial = caixaInicial(lidas[i]); ultima = i; } catch { /* tenta a anterior */ } }
      if (!inicial) inicial = caixaInicial(lidas[ultima]); // nenhuma página comporta a marca: a mensagem do erro explica
      setPaginas(lidas); setIndice(ultima); setCaixa(inicial);
      setArquivo({ nome: file.name, bytes, assinaturas: 0 });
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível abrir este PDF."); if (entrada.current) entrada.current.value = ""; }
    finally { setOcupado(false); }
  }
  function irPara(novo: number) {
    if (!paginas[novo] || novo === indice) return;
    // a conta é feita AQUI, fora do atualizador de estado: se a página nova for pequena demais para a marca, o erro cai no
    // catch e vira mensagem (dentro do atualizador ele escaparia para a tela de erro do aplicativo); a página só muda se deu certo
    try {
      const atual = caixaRef.current;
      const nova = atual && pagina ? levarParaPagina(atual, pagina, paginas[novo]) : caixaInicial(paginas[novo]);
      setCaixa(nova); setIndice(novo); setErro("");
    }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível usar esta página."); }
  }
  /** Ponto do toque em pt da página (como aparece na tela). */
  function ponto(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * pagina!.largura, y: ((e.clientY - r.top) / r.height) * pagina!.altura };
  }
  function tocar(e: React.PointerEvent<HTMLDivElement>) {
    const c = caixaRef.current; if (!c || !pagina || ocupado) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = ponto(e);
    const dentro = p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h;
    // Tocou na marca: arrasta mantendo o ponto pego. Tocou fora: a marca vai para lá.
    const nova = dentro ? c : centralizarEm(c, p.x, p.y, pagina);
    arraste.current = { dx: p.x - nova.x, dy: p.y - nova.y };
    setCaixa(nova);
  }
  function arrastar(e: React.PointerEvent<HTMLDivElement>) {
    if (!arraste.current || !pagina || !caixaRef.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = ponto(e);
    setCaixa(posicionarCaixa(caixaRef.current, p.x - arraste.current.dx, p.y - arraste.current.dy, pagina));
  }
  const soltar = () => { arraste.current = null; };
  function mudarTamanho(escala: number) { if (caixa && pagina) setCaixa(redimensionar(caixa, escala, pagina)); }

  async function assinar() {
    if (!arquivo || !cert || !caixa || !pagina || !situacao?.usavel || !senha) return;
    setOcupado(true); setErro("");
    try {
      // Relê o certificado no armazenamento do navegador AGORA: o objeto da memória pode estar velho (outra aba removeu,
      // trocou ou esqueceu a senha). Assina só com o registro relido.
      const conferencia = conferirAntesDeAssinar(await atualizarLista(), cert.id, !lembrada);
      if (!conferencia.ok) {
        if (conferencia.motivo === "senha") { setLembrada(false); setSenha(""); }
        setErro(conferencia.mensagem); return;
      }
      const relido = conferencia.cert;
      let senhaUsada = senha;
      if (conferencia.usarSenhaSalva) {
        const salva = await recuperarSenha(relido);
        if (!salva) { setLembrada(false); setSenha(""); setErro(MSG_SENHA_ESQUECIDA); return; }
        senhaUsada = salva;
      } else {
        // Senha digitada agora: confere e guarda cifrada neste aparelho (o mesmo fluxo do contrato); depois não pergunta mais.
        await guardarSenha(relido, senhaUsada); setLembrada(true);
      }
      const montar = async (certificado: Uint8Array, atual: Uint8Array[]) => {
        try { return (await cadeia.mutateAsync({ certificado: bytesBase64(certificado), cadeia: atual.map(bytesBase64) })).intermediarios.map(base64Bytes); }
        catch { return []; }
      };
      const { bytes } = await assinarNoAssinador(arquivo.bytes, relido, senhaUsada, indice, caixa, montar);
      baixar(bytes, nomeAssinado(arquivo.nome));
      const assinaturas = arquivo.assinaturas + 1;
      // Próxima assinatura sai sobre este arquivo já assinado (atualização incremental: a anterior continua válida).
      setArquivo({ ...arquivo, bytes, assinaturas });
      toast.success(assinaturas > 1 ? `PDF baixado com ${assinaturas} assinaturas.` : "PDF assinado e baixado.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Não foi possível assinar o PDF.";
      if (msg === "Senha do certificado incorreta.") { setLembrada(false); setSenha(""); setErro("A senha do certificado não abriu o arquivo. Digite a senha para continuar."); }
      else setErro(msg);
    } finally { setOcupado(false); }
  }

  const escala = caixa ? escalaDaCaixaNaTela(caixa) : 1;
  const escalaMax = pagina ? (() => { try { return limitarEscala(ESCALA_ASSINADOR.max, pagina); } catch { return ESCALA_ASSINADOR.max; } })() : ESCALA_ASSINADOR.max;
  const escalaMin = Math.min(ESCALA_ASSINADOR.min, escalaMax);
  const fator = tamanhoTela && pagina ? tamanhoTela.width / pagina.largura : 0;
  const marca = caixa && fator ? layoutDaMarca(caixa.w * fator, caixa.h * fator, linhasDaMarca(cert?.titular || "Titular do certificado", cert?.documento || "", new Date())) : undefined;
  const usaveis = certificados.filter(c => situacaoCertificado(c).usavel);

  return <section className="space-y-5 rounded-lg bg-[#2C3E50] p-5">
    <div><h2 className="text-xl font-bold text-[#C9A961]">Assinador</h2>
      <p className="text-sm text-gray-300">Assine qualquer PDF com um certificado digital salvo neste navegador. O arquivo, a senha e o certificado não saem deste aparelho; o PDF assinado é baixado aqui.</p></div>
    {erro && <p role="alert" className="text-red-300">{erro}</p>}

    <div className="space-y-2"><Label htmlFor="assinador-arquivo" className="text-base font-semibold">1. Arquivo PDF</Label>
      <Input ref={entrada} id="assinador-arquivo" type="file" accept="application/pdf,.pdf" disabled={ocupado} onChange={e => void escolherArquivo(e.target.files?.[0])}
        className="h-auto min-h-11 w-full min-w-0 text-slate-100 file:mr-2 file:text-slate-100" />
      {arquivo && <p className="break-all text-sm text-gray-300">{arquivo.nome} · {paginas.length} {paginas.length === 1 ? "página" : "páginas"}{arquivo.assinaturas ? ` · ${arquivo.assinaturas} assinatura(s) feita(s) aqui` : ""}</p>}
    </div>

    <div className="space-y-2"><Label htmlFor="assinador-certificado" className="text-base font-semibold">2. Certificado</Label>
      {!certificados.length ? <div className="space-y-2 rounded border border-amber-400/60 p-3">
        <p>Nenhum certificado digital salvo neste navegador. A importação do A1 (.pfx ou .p12) fica em <strong>Certificados digitais</strong>.</p>
        <Button type="button" variant="outline" onClick={irParaCertificados}>Ir para Certificados digitais</Button></div> : <>
        <select id="assinador-certificado" value={selecionado} disabled={ocupado} onChange={e => setSelecionado(e.target.value)} className="min-h-11 w-full rounded border border-slate-500 bg-[#1A2332] p-2">
          <option value="" disabled>Selecione um certificado</option>
          {certificados.map(c => { const s = situacaoCertificado(c); return <option key={c.id} value={c.id} disabled={!s.usavel}>
            {c.titular}{c.documento ? ` · CPF/CNPJ ${c.documento}` : ""} · válido até {data(c.vencimento)}{c.padrao ? " · Padrão" : ""}{s.usavel ? "" : " · VENCIDO/INDISPONÍVEL"}</option>; })}
        </select>
        {!usaveis.length && <p role="alert" className="text-amber-200">Todos os certificados salvos estão vencidos ou ainda não valem. Importe o certificado renovado em Certificados digitais.</p>}
        {cert && <p className="text-sm text-gray-300">Emitido por {cert.emissor} · válido de {data(cert.inicio)} até {data(cert.vencimento)} · {situacao?.texto}</p>}
        {cert && situacao?.usavel && (lembrada ? <p className="text-sm text-green-300">Senha salva neste aparelho.</p> : <>
          <Label htmlFor="assinador-senha">Senha do certificado (será salva neste aparelho)</Label>
          <Input id="assinador-senha" type="password" autoComplete="off" value={senha} disabled={ocupado} onChange={e => setSenha(e.target.value)} /></>)}
      </>}
    </div>

    {arquivo && pagina && caixa && <div className="space-y-3"><p className="text-base font-semibold">3. Onde vai a assinatura</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant={indice === 0 ? "default" : "outline"} disabled={ocupado} onClick={() => irPara(paginaDoAtalho("primeira", paginas.length))}>Primeira página</Button>
        <Button type="button" size="sm" variant={paginas.length > 1 && indice === 1 ? "default" : "outline"} disabled={ocupado || paginas.length < 2} onClick={() => irPara(paginaDoAtalho("segunda", paginas.length))}>Segunda página</Button>
        <Button type="button" size="sm" variant={indice === paginas.length - 1 ? "default" : "outline"} disabled={ocupado} onClick={() => irPara(paginaDoAtalho("ultima", paginas.length))}>Última página</Button>
        <label className="flex items-center gap-2 text-sm">Página
          <select value={indice} disabled={ocupado} onChange={e => irPara(Number(e.target.value))} className="min-h-9 rounded border border-slate-500 bg-[#1A2332] p-1">
            {paginas.map(p => <option key={p.indice} value={p.indice}>{p.indice + 1}</option>)}
          </select> de {paginas.length}</label>
      </div>
      <p className="text-sm text-gray-300">Toque na página para levar a assinatura até lá, ou arraste a marca com o dedo ou o mouse. Ela nunca sai da página.</p>
      <div ref={area} style={tamanhoTela ? { width: tamanhoTela.width, aspectRatio: `${tamanhoTela.width} / ${tamanhoTela.height}` } : undefined} className="relative max-w-full touch-none select-none overflow-hidden bg-white"
        onPointerDown={tocar} onPointerMove={arrastar} onPointerUp={soltar} onPointerCancel={soltar}>
        <canvas ref={canvas} className="block h-auto w-full" />
        {pdf && <div className="pointer-events-none absolute overflow-hidden border-solid border-blue-700 bg-blue-100/80 text-blue-950"
          style={{ left: `${(caixa.x / pagina.largura) * 100}%`, top: `${(caixa.y / pagina.altura) * 100}%`, width: `${(caixa.w / pagina.largura) * 100}%`, height: `${(caixa.h / pagina.altura) * 100}%`, borderWidth: marca?.borda }}>
          {marca?.linhas.map((l, i) => <div key={i} className="absolute whitespace-nowrap" style={{ left: l.x - marca.borda, top: l.topo - marca.borda, fontSize: marca.fonte, lineHeight: `${marca.entrelinha}px`, fontFamily: "Helvetica, Arial, sans-serif" }}>{l.texto}</div>)}
        </div>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">Tamanho
        <Button type="button" size="sm" variant="outline" aria-label="Diminuir assinatura" disabled={ocupado || escala <= escalaMin + 1e-6} onClick={() => mudarTamanho(escala - 0.1)}>−</Button>
        <input aria-label="Tamanho da assinatura" type="range" min={escalaMin} max={escalaMax} step="0.05" value={escala} disabled={ocupado} onChange={e => mudarTamanho(Number(e.target.value))} className="min-w-32 flex-1" />
        <Button type="button" size="sm" variant="outline" aria-label="Aumentar assinatura" disabled={ocupado || escala >= escalaMax - 1e-6} onClick={() => mudarTamanho(escala + 0.1)}>+</Button>
        <span className="tabular-nums">{Math.round(escala * 100)}%</span>
      </div>
    </div>}

    <div className="space-y-2">
      <Button type="button" className="min-h-11 bg-[#C9A961] font-bold text-[#1A2332]" disabled={ocupado || !arquivo || !caixa || !cert || !situacao?.usavel || !senha} onClick={() => void assinar()}>
        {ocupado ? "Assinando…" : arquivo?.assinaturas ? "Assinar de novo e baixar" : "4. Assinar e baixar"}</Button>
      {arquivo?.assinaturas ? <p className="text-sm text-gray-300">Para outra assinatura no mesmo arquivo, escolha a página, a posição ou outro certificado e toque de novo. As assinaturas anteriores continuam válidas.</p> : null}
      <p className="text-xs text-gray-400">Assinatura digital PAdES com o certificado escolhido, sem carimbo de tempo. Para validação oficial, use o VALIDAR do ITI.</p>
    </div>
  </section>;
}
