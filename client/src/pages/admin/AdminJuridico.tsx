import { FormEvent, lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, FileText, MessageSquare, Paperclip, PenLine, Plus, Scale, Send, Trash2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { formatCurrency } from "@/lib/format";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { mutarComProgresso } from "@/lib/envio-progresso";
import { useChatComAnteriores } from "@/hooks/useChatComAnteriores";
import { rotulo } from "@shared/rotulos";
import { ASSINATURA_STATUS, CONTRATO_STATUS, CONTRATO_TIPOS, ContratoInput } from "../../../../shared/juridico";

import { FormularioModeloContrato } from "@/components/admin/FormularioModeloContrato";
import { lerCamposModelo, modeloNovo, MODELOS_CONTRATO } from "@shared/contratos/modelos";

import { nomeContrato, tituloContrato, faseDocumento } from "@shared/contratos/documentos";
import { rotuloAssinatura } from "@shared/rotulos";
import { anexarPdfDoFormulario } from "@/lib/juridico-arquivos";
const CertificadosJuridico = lazy(() => import("@/components/admin/CertificadosJuridico"));
const AssinadorJuridico = lazy(() => import("@/components/admin/AssinadorJuridico"));
import ValidacaoAssinatura from "@/components/admin/ValidacaoAssinatura";

const labels: Record<string, string> = {
  ...MODELOS_CONTRATO,
  compra_venda: "Compra e venda", construcao: "Construção", prestacao_servicos: "Prestação de serviços",
  corretagem: "Corretagem", locacao: "Locação", permuta: "Permuta", consultoria_juridica: "Consultoria jurídica", outro: "Outro",
};
const money = (value: string | number | null | undefined) => formatCurrency(Number(value || 0));
const optionalId = (value: FormDataEntryValue | null) => value && value !== "none" ? Number(value) : null;

export default function AdminJuridico() {
  const utils = trpc.useUtils();
  // EPIC-029 S-4: o atalho do cartão do certificado fiscal (Integrações) abre direto em "Certificados digitais".
  const [tab, setTab] = useState<"contratos" | "chat" | "certificados" | "assinador">(() => new URLSearchParams(window.location.search).get("aba") === "certificados" ? "certificados" : "contratos");
  const { data: usuario } = trpc.auth.me.useQuery();
  const [documentoAssinar, setDocumentoAssinar] = useState<{ id: number; contractId: number; name: string } | null>(null);
  const [anexando, setAnexando] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [leadInicial, setLeadInicial] = useState<string>();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // Item 11 (18/10): "Abrir no Jurídico" a partir do lead abre direto o contrato.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get("contrato"));
    const novo = params.get("novo");
    if (novo && /^\d+$/.test(novo)) { setLeadInicial(novo); setFormOpen(true); }
    if (Number.isInteger(id) && id > 0) setSelectedId(id);
  }, []);
  const [chatLeadId, setChatLeadId] = useState<number | null>(null);
  const { data: contracts = [] } = trpc.juridico.list.useQuery({});
  const { data: options } = trpc.juridico.options.useQuery();
  const { data: modelOptions, error: modelOptionsError } = trpc.juridico.modelOptions.useQuery(undefined, { enabled: formOpen && !selectedId });
  const { data: detail } = trpc.juridico.getById.useQuery({ id: selectedId || 0 }, { enabled: !!selectedId });
  const { data: chats = [] } = trpc.juridico.chats.useQuery(undefined, { enabled: tab === "chat" });
  // EPIC-033 S-4 (C3): uma linha por cliente (última mensagem e não lidas) e o histórico de cada um em páginas.
  const chatPagina = trpc.juridico.chatMessages.useQuery({ leadId: chatLeadId ?? 0 }, { enabled: tab === "chat" && !!chatLeadId });
  const chatAberto = useChatComAnteriores({
    recentes: chatPagina.data,
    buscarAnteriores: antesDe => utils.juridico.chatMessages.fetch({ leadId: chatLeadId ?? 0, antesDe }),
    chave: chatLeadId,
  });
  const invalidate = async () => Promise.all([utils.juridico.list.invalidate(), utils.juridico.getById.invalidate(), utils.juridico.chats.invalidate(), utils.juridico.chatMessages.invalidate()]);
  // EPIC-033 S-4 (C9): abrir a conversa marca como lidas as mensagens do cliente (sem botão novo); o contador some da lista.
  const ultimaMarcacao = useRef<string | null>(null);
  // Em erro o pedido fica guardado (sem nova tentativa em laço — Codex #362); trocar de conversa ou chegar mensagem nova tenta de novo.
  const marcarLido = trpc.juridico.markChatRead.useMutation({ onSuccess: () => utils.juridico.chats.invalidate() });
  useEffect(() => { ultimaMarcacao.current = null; }, [chatLeadId]);
  const naoLidasAbertas = chats.find(c => c.leadId === chatLeadId)?.naoLidas ?? 0;
  // Codex #362: trocar de conversa enquanto a marcação anterior ainda está em andamento não pode deixar a nova sem marcar —
  // a condição é reavaliada quando a marcação termina; o mesmo pedido (cliente + contagem) não é repetido.
  useEffect(() => {
    if (tab !== "chat" || !chatLeadId || marcarLido.isPending) return;
    // Sem não lidas: libera a próxima marcação (mensagem nova depois de zerar volta a ser marcada — Codex #362).
    if (naoLidasAbertas <= 0) { ultimaMarcacao.current = null; return; }
    const pedido = `${chatLeadId}:${naoLidasAbertas}`;
    if (ultimaMarcacao.current === pedido) return;
    ultimaMarcacao.current = pedido;
    marcarLido.mutate({ leadId: chatLeadId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, chatLeadId, naoLidasAbertas, marcarLido.isPending]);
  const criar = trpc.juridico.create.useMutation({ onSuccess: async item => { await invalidate(); setFormOpen(false); setSelectedId(item.id); toast.success("Contrato criado"); }, onError: e => toast.error(e.message) });
  const gerar = trpc.juridico.generatePdf.useMutation({ onSuccess: async () => { await invalidate(); toast.success("PDF gerado e salvo nos documentos do contrato"); }, onError: e => toast.error(e.message) });
  const confirmar = trpc.juridico.confirmarAssinaturas.useMutation({onSuccess:async()=>{await invalidate();toast.success("Contrato confirmado como assinado por todos");},onError:e=>toast.error(e.message)});
  const enviar = trpc.juridico.enviarParaAssinatura.useMutation({onSuccess:async r=>{await invalidate();toast.success(r.emailEnviado?"Contrato enviado por e-mail e disponível no portal":"Contrato disponível no portal para assinatura");},onError:e=>toast.error(e.message)});
  const atualizar = trpc.juridico.update.useMutation({ onSuccess: async () => { await invalidate(); setFormOpen(false); toast.success("Contrato atualizado"); }, onError: e => toast.error(e.message) });
  const status = trpc.juridico.setStatus.useMutation({ onSuccess: invalidate, onError: e => toast.error(e.message) });
  const excluir = trpc.juridico.delete.useMutation({ onSuccess: async () => { await invalidate(); setSelectedId(null); toast.success("Contrato excluído"); }, onError: e => toast.error(e.message) });
  const deleteDocument = trpc.juridico.deleteDocument.useMutation({ onSuccess: invalidate, onError: e => toast.error(e.message) });
  const send = trpc.juridico.sendMessage.useMutation({ onSuccess: invalidate, onError: e => toast.error(e.message) });
  // Retentativa automática: ao abrir o contrato, confere de novo (no servidor, com limites) as pendências de rede cuja
  // vez chegou. Uma vez por documento enquanto a tela estiver aberta; o servidor decide se já pode e nunca dá verde por timeout.
  const revalidar = trpc.juridico.revalidarDocumento.useMutation({ onSuccess: async () => { await utils.juridico.getById.invalidate(); } });
  const revalidados = useRef(new Set<number>());
  // "Conferir novamente" (admin): confere de novo, no servidor, um documento pendente ou inválido pelos mesmos bytes.
  const conferirDeNovo = trpc.juridico.revalidarDocumento.useMutation({
    onSuccess: async r => {
      await utils.juridico.getById.invalidate();
      if (!r) toast.error("A conferência não está disponível agora.");
      // O servidor aceita no máximo uma nova conferência por minuto por documento; quando recusa, devolve reconferida=false.
      else if (r.reconferida === false) toast.info("Conferido há pouco: aguarde um minuto para conferir de novo.");
      else if (r.estado === "valida") toast.success("Conferência refeita: assinatura válida.");
      else toast.warning(`Conferência refeita: ${r.estado === "pendente" ? "pendente" : "inválida"}. ${r.motivo}`);
    },
    onError: e => toast.error(e.message),
  });
  useEffect(() => {
    for (const v of detail?.validacoes || []) {
      if (v.estado !== "pendente" || !v.transitoria || !v.proximaTentativa || new Date(v.proximaTentativa) > new Date() || revalidados.current.has(v.documentId)) continue;
      revalidados.current.add(v.documentId);
      revalidar.mutate({ documentId: v.documentId });
      break;
    }
  }, [detail?.validacoes]);

  async function openDocument(id: number, fileName: string) {
    try {
      const content = await utils.juridico.documentContent.fetch({ id });
      baixarPdf(content.base64, fileName || "documento.pdf");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Falha ao consultar documento"); }
  }

  function baixarPdf(base64: string, fileName: string) {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const chatLeads = useMemo(() => {
    const lista = chats.map(item => ({ id: item.leadId, name: item.leadName, naoLidas: item.naoLidas }));
    const escolhido = chatLeadId && !lista.some(l => l.id === chatLeadId) ? (options?.leads || []).find(lead => lead.id === chatLeadId) : undefined;
    return escolhido ? [{ id: escolhido.id, name: escolhido.name, naoLidas: 0 }, ...lista] : lista;
  }, [chats, options, chatLeadId]);
  const totalActive = contracts.filter(item => item.contract.status === "ativo").reduce((sum, item) => sum + Number(item.contract.value), 0);

  function payload(form: HTMLFormElement): ContratoInput {
    const data = new FormData(form);
    return {
      number: String(data.get("number") || "") || undefined,
      type: String(data.get("type")) as ContratoInput["type"], status: String(data.get("status")) as ContratoInput["status"],
      partyA: String(data.get("partyA") || ""), partyADocument: String(data.get("partyADocument") || "") || null,
      partyB: String(data.get("partyB") || ""), partyBDocument: String(data.get("partyBDocument") || "") || null,
      leadId: optionalId(data.get("leadId")), propertyId: optionalId(data.get("propertyId")), value: Number(data.get("value") || 0),
      dueAt: data.get("dueAt") ? new Date(String(data.get("dueAt")) + "T12:00:00") : null,
      description: String(data.get("description") || ""), clauses: String(data.get("clauses") || ""),
      signatureStatus: String(data.get("signatureStatus")) as ContratoInput["signatureStatus"],
    };
  }

  async function handlePdf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!detail) return;
    const form = event.currentTarget, contractId = detail.contract.id;
    setAnexando(true);
    try {
      await anexarPdfDoFormulario(form, data => mutarComProgresso("juridico.uploadDocument", { contractId, ...data }, { item: "PDF" }));
      await invalidate(); toast.success("Documento anexado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao anexar o PDF"); }
    finally { setAnexando(false); }
  }

  return <div className="min-h-screen bg-[#1A2332] text-white">
    <header className="border-b border-[#C9A961]/20 bg-[#0F1923] px-4 py-4 md:px-6"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3"><Link href="/admin"><Button variant="ghost" size="icon"><ArrowLeft /></Button></Link><Scale className="text-[#C9A961]" /><div><h1 className="text-2xl font-bold text-[#C9A961]">Jurídico</h1><p className="text-sm text-gray-400">Contratos, documentos, assinatura e atendimento</p></div></div>
      <Button onClick={() => { setSelectedId(null); setLeadInicial(undefined); setFormOpen(true); }} className="bg-[#C9A961] font-bold text-[#1A2332]"><Plus className="mr-2 h-4 w-4" /> Novo contrato</Button>
    </div></header>
    <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
      <div className="grid gap-3 sm:grid-cols-3">{[["Contratos", contracts.length], ["Ativos", contracts.filter(x => x.contract.status === "ativo").length], ["Valor em carteira", money(totalActive)]].map(([label, value]) => <Card key={label} className="border-[#C9A961]/20 bg-[#2C3E50] text-white"><CardContent className="pt-5"><p className="text-sm text-gray-300">{label}</p><p className="text-2xl font-bold text-[#C9A961]">{value}</p></CardContent></Card>)}</div>
      <div className="flex flex-wrap gap-2"><Button variant={tab === "contratos" ? "default" : "outline"} onClick={() => setTab("contratos")}><FileText className="mr-2 h-4 w-4" />Contratos</Button><Button variant={tab === "chat" ? "default" : "outline"} onClick={() => setTab("chat")}><MessageSquare className="mr-2 h-4 w-4" />Atendimento</Button><Button variant={tab === "certificados" ? "default" : "outline"} onClick={() => setTab("certificados")}>Certificados digitais</Button><Button variant={tab === "assinador" ? "default" : "outline"} onClick={() => setTab("assinador")}><PenLine className="mr-2 h-4 w-4" />Assinador</Button></div>
      {tab === "assinador" ? usuario && <Suspense fallback={<p>Carregando assinador…</p>}><AssinadorJuridico owner={usuario.id} irParaCertificados={() => setTab("certificados")} /></Suspense> : tab === "certificados" ? usuario && <Suspense fallback={<p>Carregando certificados…</p>}><CertificadosJuridico owner={usuario.id} admin={usuario.role === "admin"} fechar={() => {}} concluiu={invalidate} /></Suspense> : tab === "contratos" ? <Card className="border-[#C9A961]/20 bg-[#2C3E50] text-white"><CardContent className="space-y-2 pt-6">{contracts.length === 0 ? <p className="py-10 text-center text-gray-400">Nenhum contrato cadastrado</p> : contracts.map(({ contract, leadName, propertyTitle }) => <button key={contract.id} onClick={() => setSelectedId(contract.id)} className="grid w-full gap-2 rounded-lg bg-[#1A2332] p-4 text-left text-white hover:ring-1 hover:ring-[#C9A961]/50 md:grid-cols-4">
        <div><p className="font-semibold">{tituloContrato(contract.partyB)}</p><p className="text-xs text-gray-400">{labels[contract.type] || contract.type}</p></div><div><p>{contract.partyA || leadName || "Parte não informada"}</p><p className="text-xs text-gray-400">{propertyTitle || "Sem imóvel"}</p></div><div><p className="text-[#C9A961]">{money(contract.value)}</p><p className="text-xs text-gray-300">{rotulo(contract.status)}</p></div><div><p className="text-sm">Assinatura: {rotuloAssinatura(contract.signatureStatus)}</p></div>
      </button>)}</CardContent></Card> : <div className="grid gap-4 md:grid-cols-[280px_1fr]"><Card className="border-[#C9A961]/20 bg-[#2C3E50] text-white"><CardContent className="space-y-2 pt-6"><Select value={chatLeadId ? String(chatLeadId) : undefined} onValueChange={v => setChatLeadId(Number(v))}><SelectTrigger><SelectValue placeholder="Selecionar cliente" /></SelectTrigger><SelectContent>{(options?.leads || []).map(lead => <SelectItem key={lead.id} value={String(lead.id)}>{lead.name}</SelectItem>)}</SelectContent></Select>{chatLeads.map(lead => <Button key={lead.id} variant="ghost" className="w-full justify-between" onClick={() => setChatLeadId(lead.id)}><span className="truncate">{lead.name}</span>{lead.naoLidas > 0 && <span className="ml-2 rounded-full bg-[#C9A961] px-2 text-xs font-bold text-[#1A2332]" aria-label={`${lead.naoLidas} não lida(s)`}>{lead.naoLidas}</span>}</Button>)}</CardContent></Card><Card className="border-[#C9A961]/20 bg-[#2C3E50] text-white"><CardContent className="pt-6"><div className="mb-4 h-[360px] space-y-2 overflow-y-auto rounded bg-[#1A2332] p-3">{chatAberto.temAnteriores && <div className="text-center"><Button type="button" size="sm" variant="outline" disabled={chatAberto.carregando} onClick={() => void chatAberto.carregarAnteriores()}>{chatAberto.carregando ? "Carregando..." : "Carregar anteriores"}</Button>{chatAberto.erro && <p className="mt-1 text-xs text-red-300">{chatAberto.erro}</p>}</div>}{chatAberto.mensagens.map(message => <div key={message.id} className={`max-w-[80%] rounded p-2 text-sm ${message.sender === "cliente" ? "bg-slate-700" : "ml-auto bg-[#C9A961] text-[#1A2332]"}`}><p>{message.text}</p><p className="mt-1 text-[10px] opacity-60">{new Date(message.createdAt).toLocaleString("pt-BR")}</p></div>)}</div><form onSubmit={event => { event.preventDefault(); if (!chatLeadId) return; const data = new FormData(event.currentTarget); send.mutate({ leadId: chatLeadId, text: String(data.get("text")) }); event.currentTarget.reset(); }} className="flex gap-2"><Input name="text" required placeholder="Mensagem ao cliente" /><Button type="submit" disabled={!chatLeadId}><Send className="h-4 w-4" /></Button></form></CardContent></Card></div>}
    </main>

    <Dialog open={formOpen} onOpenChange={setFormOpen}><DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto border-[#C9A961]/30 bg-[#1A2332] text-white"><DialogHeader><DialogTitle>{detail ? "Editar contrato" : "Novo contrato"}</DialogTitle></DialogHeader>{detail ? <ContractForm initial={detail.contract} options={options} onSubmit={event => {
      event.preventDefault(); atualizar.mutate({ id: detail.contract.id, data: payload(event.currentTarget) });
    }} /> : modelOptions ? <FormularioModeloContrato opcoes={modelOptions} leadId={leadInicial} pending={criar.isPending}
      salvar={(form) => criar.mutate(lerCamposModelo(form))} /> : <p role={modelOptionsError ? "alert" : "status"}>{modelOptionsError?.message || "Carregando dados do contrato…"}</p>}</DialogContent></Dialog>
    <Dialog open={!!detail && !formOpen} onOpenChange={open => !open && setSelectedId(null)}><DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto border-[#C9A961]/30 bg-[#1A2332] text-white">{detail && <><DialogHeader><DialogTitle>{tituloContrato(detail.contract.partyB)}</DialogTitle></DialogHeader><div className="grid gap-3 rounded bg-[#2C3E50] p-4 sm:grid-cols-3"><div><p className="text-xs text-gray-300">Parte A</p><p>{detail.contract.partyA || "—"}</p></div><div><p className="text-xs text-gray-300">Parte B</p><p>{detail.contract.partyB || "—"}</p></div><div><p className="text-xs text-gray-300">Valor</p><p>{money(detail.contract.value)}</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2"><div><Label>Status</Label><Select value={detail.contract.status} onValueChange={value => status.mutate({ id: detail.contract.id, status: value as typeof CONTRATO_STATUS[number] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CONTRATO_STATUS.map(v => <SelectItem key={v} value={v}>{rotulo(v)}</SelectItem>)}</SelectContent></Select></div><div><Label>Assinatura</Label><p>{rotuloAssinatura(detail.contract.signatureStatus)}</p></div></div>
      <div><h3 className="mb-2 font-semibold text-[#C9A961]">Documentos</h3>{detail.documents.map(doc => <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#2C3E50] p-2">{doc.driveFileId || !doc.url
        ? <button type="button" onClick={() => void openDocument(doc.id, doc.type === "anexo" ? doc.name : nomeContrato(detail.contract.partyB,doc.type))} className="text-sm underline">{doc.type === "anexo" ? doc.name : nomeContrato(detail.contract.partyB,doc.type)} · {faseDocumento(doc.type)}</button>
        : <a href={doc.url ?? "#"} target="_blank" rel="noreferrer" className="text-sm underline">{doc.type === "anexo" ? doc.name : nomeContrato(detail.contract.partyB,doc.type)} · {faseDocumento(doc.type)}</a>}{detail.validacoes?.find(v => v.documentId === doc.id) && <ValidacaoAssinatura v={detail.validacoes.find(v => v.documentId === doc.id)!} conferindo={conferirDeNovo.isPending && conferirDeNovo.variables?.documentId === doc.id} onConferirNovamente={() => conferirDeNovo.mutate({ documentId: doc.id, manual: true })} />}{!["assinatura_digital","assinado","recebido_assinado"].includes(doc.type) && detail.contract.signatureStatus !== "assinado" && <Button type="button" variant="outline" disabled={!!doc.url && !doc.driveFileId} onClick={() => setDocumentoAssinar({id:doc.id,contractId:detail.contract.id,name:nomeContrato(detail.contract.partyB,doc.type)})}>Assinar digitalmente</Button>}
        {doc.type === "recebido_assinado" && usuario?.role === "admin" && <Button variant="outline" disabled={confirmar.isPending} onClick={()=>{if(confirm("Conferi este PDF e confirmo que todas as partes e testemunhas assinaram."))confirmar.mutate({documentId:doc.id,confirmado:true});}}>Confirmar assinatura de todos</Button>}
        {doc.type === "assinatura_digital" && detail.contract.signatureStatus !== "assinado" && <><Button variant="outline" disabled={enviar.isPending} onClick={()=>{if(confirm("Enviar este contrato assinado ao e-mail cadastrado do cliente e disponibilizar no portal?"))enviar.mutate({id:detail.contract.id,email:true});}}>Enviar ao cliente por e-mail e portal</Button><Button variant="outline" disabled={enviar.isPending} onClick={()=>enviar.mutate({id:detail.contract.id,email:false})}>Disponibilizar no portal</Button></>}<Button size="icon" variant="ghost" aria-label="Excluir documento" onClick={() => deleteDocument.mutate({ id: doc.id })}><Trash2 className="h-4 w-4 text-red-400" /></Button></div>)}<form onSubmit={handlePdf} className="mt-3 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"><Input name="file" type="file" accept="application/pdf" required className="h-auto min-h-10 w-full min-w-0 overflow-hidden text-slate-100 file:mr-2 file:text-slate-100" /><Select name="type" defaultValue="anexo"><SelectTrigger className="w-full min-w-0"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="anexo">Anexo</SelectItem><SelectItem value="contrato_gerado">Contrato gerado</SelectItem><SelectItem value="assinado">Recebido assinado (conferir)</SelectItem></SelectContent></Select><Button type="submit" disabled={anexando}><Paperclip className="mr-2 h-4 w-4" />Anexar</Button></form></div>
      {detail.contract.signatureDate && <p>Data da assinatura {detail.contract.signatureDate.split("-").reverse().join("/")}</p>}
      {detail.contract.signers && <ul className="list-disc pl-5 text-sm">{detail.contract.signers.map((nome, i) => <li key={i}>{nome}</li>)}</ul>}
      <div className="flex gap-2">{modeloNovo(detail.contract.type) ?
        <Button disabled={gerar.isPending} onClick={() => gerar.mutate({ id: detail.contract.id })} className="flex-1 bg-[#C9A961] text-[#1A2332]">{gerar.isPending ? "Gerando e salvando…" : "Gerar PDF"}</Button> :
        <Button onClick={() => setFormOpen(true)} className="flex-1 bg-[#C9A961] text-[#1A2332]">Editar contrato</Button>}<Button variant="destructive" onClick={() => confirm("Excluir contrato e documentos?") && excluir.mutate({ id: detail.contract.id })}><Trash2 className="h-4 w-4" /></Button></div>
    </>}</DialogContent></Dialog>
    {documentoAssinar && usuario && <Suspense fallback={<p role="status">Carregando assinador…</p>}><CertificadosJuridico key={documentoAssinar.id} owner={usuario.id} documento={documentoAssinar} fechar={() => setDocumentoAssinar(null)} concluiu={invalidate} irParaCertificados={() => { setDocumentoAssinar(null); setSelectedId(null); setTab("certificados"); }} /></Suspense>}
  </div>;
}

function ContractForm({ initial, options, onSubmit }: { initial?: any; options?: any; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const date = initial?.dueAt ? new Date(initial.dueAt).toISOString().slice(0, 10) : "";
  return <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2"><Field name="number" label="Número (automático se vazio)" defaultValue={initial?.number || ""} /><div><Label>Tipo</Label><Select name="type" defaultValue={initial?.type || CONTRATO_TIPOS[0]}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CONTRATO_TIPOS.map(v => <SelectItem key={v} value={v}>{labels[v]}</SelectItem>)}</SelectContent></Select></div><div><Label>Status</Label><Select name="status" defaultValue={initial?.status || "rascunho"}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CONTRATO_STATUS.map(v => <SelectItem key={v} value={v}>{rotulo(v)}</SelectItem>)}</SelectContent></Select></div><div><Label>Assinatura</Label><Select name="signatureStatus" defaultValue={initial?.signatureStatus || "pendente"}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ASSINATURA_STATUS.map(v => <SelectItem key={v} value={v}>{rotulo(v)}</SelectItem>)}</SelectContent></Select></div>
    <Field name="partyA" label="Parte A" defaultValue={initial?.partyA || "Prospecta Construções"} required /><Field name="partyADocument" label="CPF/CNPJ Parte A" defaultValue={initial?.partyADocument || ""} /><Field name="partyB" label="Parte B" defaultValue={initial?.partyB || ""} required /><Field name="partyBDocument" label="CPF/CNPJ Parte B" defaultValue={initial?.partyBDocument || ""} />
    <div><Label>Cliente/lead</Label><Select name="leadId" defaultValue={initial?.leadId ? String(initial.leadId) : "none"}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Sem vínculo</SelectItem>{(options?.leads || []).map((x: any) => <SelectItem key={x.id} value={String(x.id)}>{x.name}</SelectItem>)}</SelectContent></Select></div><div><Label>Imóvel</Label><Select name="propertyId" defaultValue={initial?.propertyId ? String(initial.propertyId) : "none"}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Sem vínculo</SelectItem>{(options?.properties || []).map((x: any) => <SelectItem key={x.id} value={String(x.id)}>{x.title}</SelectItem>)}</SelectContent></Select></div>
    <Field name="value" label="Valor" type="number" defaultValue={String(initial?.value || 0)} required /><Field name="dueAt" label="Vencimento" type="date" defaultValue={date} /><div className="md:col-span-2"><Label>Descrição</Label><Textarea name="description" defaultValue={initial?.description || ""} /></div><div className="md:col-span-2"><Label>Cláusulas</Label><Textarea name="clauses" rows={6} defaultValue={initial?.clauses || ""} /></div><Button type="submit" className="md:col-span-2 bg-[#C9A961] text-[#1A2332]">Salvar contrato</Button></form>;
}
// Campos de dinheiro (`type="number"`) usam `CurrencyInput` (entrada por
// vírgula + `parseNumeroBR`) em vez de `<input type="number">`, que
// mastiga a vírgula decimal durante a digitação. `name`+`defaultValue`
// seguem alimentando o `FormData` do submit via `<input type="hidden">`
// interno, então `payload()` continua funcionando sem mudança.
function Field({ name, label, type = "text", defaultValue, required }: { name: string; label: string; type?: string; defaultValue?: string; required?: boolean }) {
  if (type === "number") {
    return <div><Label htmlFor={name}>{label}</Label><CurrencyInput id={name} name={name} defaultValue={defaultValue ? Number(defaultValue) : 0} required={required} className="mt-1" /></div>;
  }
  return <div><Label htmlFor={name}>{label}</Label><Input id={name} name={name} type={type} defaultValue={defaultValue} required={required} className="mt-1" /></div>;
}
