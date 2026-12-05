import { useEffect, useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  ArrowLeft, MessageCircle, AlertCircle,
  Search, Send, Smartphone, Eye, Users, Plus, Save,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import type { WhatsappTemplate } from "@shared/whatsapp/templates";
import { ConexaoWhatsApp } from "@/components/whatsapp/ConexaoWhatsApp";
import { CampanhasEAvisos } from "@/components/whatsapp/CampanhasEAvisos";
import { CampanhaApiOficial, ModelosApiOficial, PainelCampanhasApiOficial } from "@/components/whatsapp/CampanhaApiOficial";
import { abaInicialCentral, abasCentralWhatsapp, linkConexaoWhatsapp, type AbaCentral } from "@shared/whatsapp/central";
import { podeOperarCampanhaOficial } from "@shared/whatsapp/ycloud";
import { parsePermissions } from "@shared/admin-permissions";
import { ConversasWhatsApp } from "@/components/whatsapp/ConversasWhatsApp";
import { VARIAVEIS_TEMPLATE, variaveisDoTexto } from "@shared/whatsapp/variaveis";
import { CampoDocumentos, CampoImovel, CampoTexto, textoDocumentosMarcados } from "@/components/whatsapp/CamposVariaveisEnvio";
import { ETAPA_TODAS, LOTE_ENVIO_WHATSAPP, PERIODOS_DASHBOARD, PERIODO_PADRAO, ROTULO_PERIODO, alternarTodosVisiveis, filtrarDestinatarios, limparVisiveis, lotesDeEnvio, podarSelecao, resumoSelecao, type PeriodoDashboard } from "@shared/whatsapp/conversas";
import { LEAD_PIPELINE_STAGES } from "@shared/lead-pipeline";

const cardCls = "bg-[#2C3E50] border-[#C9A961]/20";
const inputCls = "bg-[#1A2332] border-[#C9A961]/30 text-white";

export default function AdminWhatsApp() {
  const { user } = useAuth();
  const role = user?.role ?? "cliente";
  const utils = trpc.useUtils();

  // Pedido de 25/10: ?aba=conversas&numero=… abre direto o chat (notificações e card do lead).
  const params = new URLSearchParams(window.location.search);
  // Item 12 (25/10 noite): abre em Conversas; a aba de conexão existe só para quem não é admin.
  const [activeTab, setActiveTab] = useState<AbaCentral>(abaInicialCentral(role, params.get("aba")));
  useEffect(() => { if (!abasCentralWhatsapp(role).includes(activeTab)) setActiveTab("conversas"); }, [role, activeTab]);
  const [numeroAposEnvio, setNumeroAposEnvio] = useState<string | null>(null);
  const [selectedLeads, setSelectedLeads] = useState<number[]>([]);
  const [searchLead, setSearchLead] = useState("");
  const [etapaFiltro, setEtapaFiltro] = useState<string>(ETAPA_TODAS);
  const [enviandoLotes, setEnviandoLotes] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsappTemplate | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [servicosSelecionados, setServicosSelecionados] = useState<string[]>([]);
  // EPIC-027 C7.2: `apiOficial` = "Usar também em campanha pela API oficial" (só admin), com a categoria da Meta
  const [editor, setEditor] = useState<{ id?: number; slugPadrao?: string; nome: string; categoria: string; conteudo: string; apiOficial?: { categoria: "MARKETING" | "UTILITY" } } | null>(null);
  // EPIC-027 C7.1 (21/11): "Campanha pela API oficial" (YCloud) para quem pode operar — admin ou colaborador com o módulo WhatsApp
  // (decisão do dono). A tela só esconde; quem decide é o servidor. A configuração da integração continua só do admin.
  const podeCampanhaOficial = podeOperarCampanhaOficial({ perfil: role, ativo: user?.active ?? true, permissoes: parsePermissions(user?.permissions) });
  const [formaEnvio, setFormaEnvio] = useState<"comum" | "api_oficial">("comum");
  const [campanhaIniciada, setCampanhaIniciada] = useState(0);
  const porApiOficial = podeCampanhaOficial && formaEnvio === "api_oficial";

  const conexao = trpc.whatsapp.minhaConexao.useQuery();
  // E9 (item 7): canal do disparo e o aviso de disparo em massa bloqueado pelo número principal
  const canal = trpc.whatsapp.canalDisparo.useQuery(undefined, { retry: false });
  // Lote 03, correção 03: destinatários sempre atualizados com o CRM (ao abrir, ao voltar à aba e ao focar a janela).
  const leadsQuery = trpc.whatsapp.leadsParaEnvio.useQuery(undefined, { refetchOnMount: "always", refetchOnWindowFocus: true });
  // Lote 03, correção 04: indicadores contados no servidor, no período escolhido (padrão: 30 dias).
  const [periodo, setPeriodo] = useState<PeriodoDashboard>(PERIODO_PADRAO);
  const resumo = trpc.whatsapp.resumoEnvios.useQuery({ periodo });
  const templatesQuery = trpc.whatsapp.templates.useQuery();
  const servicosQuery = trpc.whatsapp.servicosDisponiveis.useQuery();
  const templates = templatesQuery.data ?? [];
  const situacaoOficial = trpc.whatsappOficial.situacaoDosTemplates.useQuery(undefined, { enabled: role === "admin" && activeTab === "templates", retry: false });
  const oficialDoTemplate = (id: string) => (/^\d+$/.test(id) ? situacaoOficial.data?.find(x => x.templateId === Number(id)) ?? null : null);
  const salvarTemplate = trpc.whatsapp.salvarTemplate.useMutation({
    onSuccess: (r) => {
      const o = r.apiOficial;
      if (!o) toast.success("Template salvo.");
      else if (!o.ok) toast.error(o.motivo ?? "O template foi salvo, mas não foi enviado para a API oficial.", { duration: 12_000 });
      else toast.success(o.repetido ? `Template salvo. O modelo "${o.nome}" já tinha sido enviado com este texto.` : `Template salvo e enviado para aprovação da Meta como "${o.nome}". A análise costuma levar de minutos a algumas horas.`);
      setEditor(null); utils.whatsapp.templates.invalidate(); void utils.whatsappOficial.situacaoDosTemplates.invalidate();
    },
    onError: (e) => toast.error(e.message, { duration: 12_000 }),
  });

  const enviar = trpc.whatsapp.enviar.useMutation();

  const leads = leadsQuery.data ?? [];
  // Pedido de 30/10: busca combinada com a etapa do CRM. A seleção feita antes de trocar o filtro é mantida;
  // "Selecionar todos" e "Limpar" agem só sobre os visíveis.
  const filteredLeads = filtrarDestinatarios(leads, searchLead, etapaFiltro);
  const idsVisiveis = filteredLeads.map((l) => l.id);
  const todosVisiveisMarcados = idsVisiveis.length > 0 && idsVisiveis.every((id) => selectedLeads.includes(id));
  const selecao = resumoSelecao(selectedLeads, idsVisiveis);
  const { refetch: recarregarLeads } = leadsQuery;
  useEffect(() => { if (activeTab === "enviar") recarregarLeads(); }, [activeTab, recarregarLeads]);
  // Lead excluído no CRM durante a seleção sai da seleção.
  useEffect(() => { if (leadsQuery.data) setSelectedLeads((s) => podarSelecao(s, leadsQuery.data.map((l) => l.id))); }, [leadsQuery.data]);
  const conexaoAtiva = conexao.data?.status === "conectado";
  const totalEnviadas = resumo.data?.enviadas ?? 0;
  const totalFalhas = resumo.data?.falhas ?? 0;
  const taxaLeitura = resumo.data?.taxaLeitura ?? 0;

  // Pedido de 25/10: variáveis do template preenchidas por destinatário, com prévia e campos para o que faltar.
  // Pedido de 25/10 (noite): os campos não somem a cada letra — a lista vem de `semCampoGeral` (não depende
  // do que está sendo digitado), a prévia espera a digitação parar e mantém o resultado anterior.
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [docsGeral, setDocsGeral] = useState({ marcados: [] as string[], livre: "" });
  const [docsUnico, setDocsUnico] = useState<{ leadId: number; marcados: string[]; livre: string } | null>(null);
  const variaveis = variaveisDoTexto(mensagem);
  const usaVariaveis = variaveis.length > 0;
  const usaDocumentos = variaveis.includes("documentos");
  const usaServicos = variaveis.includes("servico") || variaveis.includes("servicos");
  const unico = selectedLeads.length === 1 ? selectedLeads[0] : null;
  const docsLead = trpc.whatsapp.documentosParaEnvio.useQuery({ ids: unico ? [unico] : [] }, { enabled: usaDocumentos && unico !== null });
  // Um destinatário: o checklist dele já vem com os pendentes marcados.
  useEffect(() => {
    const d = docsLead.data?.[0];
    if (unico !== null && d && d.id === unico && docsUnico?.leadId !== unico) setDocsUnico({ leadId: unico, marcados: d.pendentes, livre: "" });
  }, [docsLead.data, unico, docsUnico?.leadId]);
  const textoServicos = servicosSelecionados.map(v => servicosQuery.data?.find(s => s.value === v)?.label ?? v).join(", ");
  const extrasEnvio: Record<string, string> = { ...extras,
    ...(usaServicos ? { servico: textoServicos, servicos: textoServicos } : {}),
    ...(usaDocumentos && unico === null ? { documentos: textoDocumentosMarcados(docsGeral.marcados, docsGeral.livre) } : {}) };
  const extrasPorLead = Object.fromEntries(selectedLeads.map(id => [String(id), {
    ...(usaDocumentos && unico === id && docsUnico?.leadId === id ? { documentos: textoDocumentosMarcados(docsUnico.marcados, docsUnico.livre) } : {}),
    ...(usaServicos ? { servico: textoServicos, servicos: textoServicos } : {}),
  }]));
  const [entradaPrevia, setEntradaPrevia] = useState({ extras: extrasEnvio, extrasPorLead });
  const chaveEntrada = JSON.stringify({ extrasEnvio, extrasPorLead });
  useEffect(() => {
    const t = setTimeout(() => setEntradaPrevia({ extras: extrasEnvio, extrasPorLead }), 400);
    return () => clearTimeout(t);
  }, [chaveEntrada]); // eslint-disable-line react-hooks/exhaustive-deps
  const previa = trpc.whatsapp.previaEnvio.useQuery(
    { mensagem, ids: selectedLeads.slice(0, LOTE_ENVIO_WHATSAPP), ...entradaPrevia },
    { enabled: usaVariaveis && selectedLeads.length > 0 && mensagem.trim().length > 0, placeholderData: keepPreviousData },
  );
  // Campos que aparecem: o que falta no cadastro de algum destinatário (documentos de 1 destinatário tem checklist próprio).
  const campos = Array.from(new Set([...(previa.data ?? []).flatMap((p) => p.semCampoGeral ?? []), ...variaveis.filter(v => v === "dia" || v === "horario")])).filter((v) => !(v === "documentos" && unico !== null) && v !== "servico" && v !== "servicos");
  const camposVazios = campos.filter((v) => !(extrasEnvio[v] ?? "").trim());
  const docsUnicoVazio = usaDocumentos && unico !== null && docsUnico?.leadId === unico && !textoDocumentosMarcados(docsUnico.marcados, docsUnico.livre);
  const bloqueado = camposVazios.length > 0 || docsUnicoVazio || (usaServicos && !servicosSelecionados.length);
  async function handleEnviar() {
    if (!mensagem.trim() || selectedLeads.length === 0) return;
    if (bloqueado) { toast.error("Preencha os campos destacados antes de enviar."); return; }
    const destinatarios = leads.filter((l) => selectedLeads.includes(l.id)).map((l) => ({ id: l.id, nome: l.name, telefone: l.phone }));
    // Pedido de 30/10: seleção grande (ex.: todos de uma etapa) vai em lotes; cada lead recebe a própria mensagem.
    let enviadas = 0, falhas = 0, erro: string | null = null;
    let numeroConversa: string | null = null;
    let historicoPendente = false;
    setEnviandoLotes(true);
    try {
      for (const lote of lotesDeEnvio(destinatarios)) {
        const r = await enviar.mutateAsync({ mensagem, destinatarios: lote, extras: extrasEnvio, extrasPorLead: Object.fromEntries(lote.map((d) => [String(d.id), extrasPorLead[String(d.id)]])) });
        if (!r.success) { erro = r.error ?? "Erro ao enviar"; break; }
        enviadas += r.enviadas; falhas += r.falhas;
        if ("numeroConversa" in r) numeroConversa = r.numeroConversa ?? numeroConversa;
        if ("historicoPendente" in r) historicoPendente ||= !!r.historicoPendente;
        if (r.error) { erro = r.error; break; }
      }
    } catch (e) {
      erro = e instanceof Error ? e.message : "Erro ao enviar";
    } finally {
      setEnviandoLotes(false);
    }
    if (enviadas + falhas > 0) { utils.whatsapp.resumoEnvios.invalidate(); utils.whatsapp.historico.invalidate(); void utils.whatsapp.conversas.invalidate(); void utils.whatsapp.mensagensConversa.invalidate(); }
    if (erro) { toast.error(enviadas + falhas > 0 ? `${erro} (${enviadas} já enviada(s) antes do erro)` : erro); return; }
    if (!enviadas) { toast.error("O WhatsApp não confirmou o envio. Confira o destinatário e a conversa antes de tentar novamente."); return; }
    if (historicoPendente) toast.warning("Envio aceito. O histórico pode demorar a aparecer.");
    if (destinatarios.length === 1 && numeroConversa) {
      setNumeroAposEnvio(numeroConversa);
      setActiveTab("conversas");
    }
    toast.success(`${enviadas} enviada(s)${falhas > 0 ? `, ${falhas} falha(s)` : ""}`, falhas > 0 ? { icon: "⚠️" } : undefined);
    setSelectedLeads([]); setMensagem(""); setSelectedTemplate(null); setExtras({}); setServicosSelecionados([]); setDocsGeral({ marcados: [], livre: "" }); setDocsUnico(null);
  }

  return (
    <div className="min-h-screen bg-[#1A2332] text-white">
      <header className="border-b border-[#C9A961]/20 bg-[#0F1923] px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 sm:gap-4">
          <Link href="/admin"><Button variant="ghost" size="icon" className="text-gray-400 hover:text-white"><ArrowLeft className="h-5 w-5" /></Button></Link>
          <h1 className="text-2xl font-bold text-[#C9A961]">Central WhatsApp</h1>
          <span className="text-sm text-gray-400">{leads.length} leads disponíveis</span>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-5">
        {/* KPIs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-gray-300">
            Mensagens: <b className="text-white">{ROTULO_PERIODO[periodo]}</b> · enviadas = entregues ao WhatsApp (enviada, entregue ou lida); falhas contadas à parte.
          </p>
          <label className="flex items-center gap-2 text-xs text-gray-300">
            Período
            <select value={periodo} onChange={(e) => setPeriodo(e.target.value as PeriodoDashboard)} className={`${inputCls} rounded-md px-2 py-1 text-xs`}>
              {PERIODOS_DASHBOARD.map((p) => <option key={p} value={p}>{ROTULO_PERIODO[p]}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Leads Disponíveis", value: leads.length, icon: Users, color: "text-[#C9A961]" },
            { label: "Mensagens Enviadas", value: totalEnviadas, icon: MessageCircle, color: "text-blue-400" },
            { label: "Taxa de Leitura", value: `${taxaLeitura}%`, icon: Eye, color: "text-green-400" },
            { label: "Falhas", value: totalFalhas, icon: AlertCircle, color: "text-red-400" },
          ].map(({ label, value, icon: Icon, color }) => (
            <Card key={label} className={cardCls}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wide">{label}</span>
                  <Icon size={15} className={color} />
                </div>
                <p className="font-black text-white text-xl">{value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-[#C9A961]/20 overflow-x-auto">
          {([
            { key: "conversas" as const, label: "Conversas", icon: Users },
            { key: "enviar" as const, label: "Enviar Mensagem", icon: Send },
            { key: "templates" as const, label: "Templates", icon: MessageCircle },
            { key: "conexao" as const, label: "Minha conexão", icon: Smartphone },
          ]).filter(({ key }) => abasCentralWhatsapp(role).includes(key)).map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`flex shrink-0 items-center gap-2 rounded-t px-4 py-3 text-xs font-bold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap ${activeTab === key ? "border-[#C9A961] bg-[#C9A961]/10 text-[#C9A961]" : "border-transparent text-gray-500 hover:bg-white/5 hover:text-white"}`}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>

        {activeTab === "conversas" && <ConversasWhatsApp numeroInicial={numeroAposEnvio ?? params.get("numero")} />}

        {/* Conexão */}
        {activeTab === "conexao" && <ConexaoWhatsApp role={role} />}
        {/* Enviar */}
        {activeTab === "enviar" && (
          <div className="space-y-4">
            {!conexaoAtiva && (
              <div className="flex items-center gap-3 border border-yellow-500/30 bg-yellow-500/10 p-4 rounded">
                <AlertCircle size={18} className="text-yellow-400 shrink-0" />
                <p className="text-sm text-yellow-200">
                  {role === "admin"
                    ? <>Conecte o WhatsApp da empresa em <a href={linkConexaoWhatsapp(role)} className="underline text-[#C9A961]">Configurações › Integrações</a>.</>
                    : role === "colaborador"
                      ? <>O WhatsApp da empresa ainda não está conectado: o administrador conecta em Configurações › Integrações.</>
                      : <>Conecte o WhatsApp (QR code ou API oficial) na aba <button type="button" className="underline text-[#C9A961]" onClick={() => setActiveTab("conexao")}>Minha conexão</button>.</>}
                </p>
              </div>
            )}
            {podeCampanhaOficial && (
              <div className="flex flex-wrap items-center gap-2 text-xs" role="radiogroup" aria-label="Forma de envio">
                <span className="text-gray-300">Forma de envio:</span>
                {([["comum", "Mensagem comum (WhatsApp Web)"], ["api_oficial", "Campanha pela API oficial"]] as const).map(([v, r]) => (
                  <button key={v} type="button" role="radio" aria-checked={formaEnvio === v} onClick={() => setFormaEnvio(v)}
                    className={`rounded border px-3 py-1.5 font-bold ${formaEnvio === v ? "border-[#C9A961] bg-[#C9A961]/15 text-[#C9A961]" : "border-[#C9A961]/20 text-gray-400 hover:text-white"}`}>{r}</button>
                ))}
              </div>
            )}
            {!porApiOficial && canal.data?.aviso && (
              <div className="flex items-center gap-3 border border-orange-500/30 bg-orange-500/10 p-3 rounded">
                <AlertCircle size={16} className="text-orange-300 shrink-0" />
                <p className="text-xs text-orange-100">{canal.data.aviso}</p>
              </div>
            )}
            <div className={`grid grid-cols-1 lg:grid-cols-2 gap-5 ${!conexaoAtiva && !porApiOficial ? "opacity-50 pointer-events-none" : ""}`}>
              <Card className={cardCls}>
                <CardHeader>
                  <CardTitle className="text-sm text-gray-300 flex flex-wrap items-center justify-between gap-2">
                    <span>Destinatários{selectedLeads.length > 0 && <span className="text-[#C9A961]"> ({selectedLeads.length})</span>}</span>
                    <select value={etapaFiltro} onChange={(e) => setEtapaFiltro(e.target.value)} aria-label="Filtrar por etapa do lead"
                      className="w-full sm:w-auto max-w-full min-w-0 rounded border border-[#C9A961]/30 bg-[#1A2332] px-2 py-1.5 text-xs font-normal text-white">
                      <option value={ETAPA_TODAS}>Todas as etapas</option>
                      {LEAD_PIPELINE_STAGES.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
                    </select>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <Input placeholder="Buscar lead..." value={searchLead} onChange={(e) => setSearchLead(e.target.value)} className={`${inputCls} pl-8`} />
                  </div>
                  <div className="space-y-1 max-h-64 overflow-y-auto">
                    {filteredLeads.map((l) => {
                      const selected = selectedLeads.includes(l.id);
                      return (
                        <label key={l.id} className={`flex items-center gap-3 p-2.5 cursor-pointer rounded border transition-colors ${selected ? "border-[#C9A961] bg-[#C9A961]/5" : "border-transparent hover:bg-[#1A2332]"}`}>
                          <input type="checkbox" checked={selected} onChange={() => setSelectedLeads((prev) => selected ? prev.filter((id) => id !== l.id) : [...prev, l.id])} className="accent-[#C9A961]" />
                          <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate">{l.name}</p><p className="text-xs text-gray-400">{l.phone}</p></div>
                        </label>
                      );
                    })}
                    {filteredLeads.length === 0 && <p className="text-xs text-gray-400 text-center py-4">Nenhum lead encontrado.</p>}
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button onClick={() => setSelectedLeads((s) => alternarTodosVisiveis(s, idsVisiveis))} disabled={!idsVisiveis.length} className="flex items-center gap-1 text-xs font-bold text-gray-400 hover:text-white">
                        <Users size={12} /> {todosVisiveisMarcados ? "Desmarcar todos" : "Selecionar todos"} ({filteredLeads.length})
                      </button>
                      {selecao.visiveis > 0 && <button onClick={() => setSelectedLeads((s) => limparVisiveis(s, idsVisiveis))} className="text-xs text-red-400 hover:underline">Limpar</button>}
                    </div>
                    <p className="text-xs text-gray-400">
                      {selecao.total} selecionado{selecao.total === 1 ? "" : "s"} no total{selecao.foraDoFiltro > 0 ? ` (${selecao.foraDoFiltro} fora deste filtro)` : ""}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {porApiOficial ? <CampanhaApiOficial leadIds={selectedLeads} aoCriar={(id) => { setCampanhaIniciada(id); setSelectedLeads([]); }} /> : <Card className={cardCls}>
                <CardHeader><CardTitle className="text-sm text-gray-300">Mensagem</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label className="text-gray-300">Template</Label>
                    <select value={selectedTemplate?.id ?? ""}
                      onChange={(e) => { const t = templates.find((t) => t.id === e.target.value) ?? null; setSelectedTemplate(t); setMensagem(t?.body ?? ""); setServicosSelecionados([]); }}
                      className={`${inputCls} w-full rounded-md px-3 py-2 text-sm mt-1`}>
                      <option value="">— Selecione um template —</option>
                      {templates.map((t) => <option key={t.id} value={t.id}>{t.category} — {t.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Mensagem</Label>
                    <textarea rows={5} value={mensagem} onChange={(e) => setMensagem(e.target.value)} placeholder="Digite a mensagem ou selecione um template..."
                      className={`${inputCls} w-full rounded-md px-3 py-2.5 text-sm mt-1 resize-none font-mono`} />
                    <p className="text-xs text-gray-400 mt-1">{mensagem.length} caracteres</p>
                  </div>
                  {usaVariaveis && selectedLeads.length > 0 && (
                    <div className="space-y-3 border-t border-[#C9A961]/10 pt-3">
                      {usaServicos && <div><Label className="text-gray-300">Serviços da mensagem</Label><div className="mt-2 grid gap-2 sm:grid-cols-2">{(servicosQuery.data ?? []).map(s => <label key={s.value} className="flex items-center gap-2 text-xs text-gray-200"><input type="checkbox" className="accent-[#C9A961]" checked={servicosSelecionados.includes(s.value)} onChange={() => setServicosSelecionados(v => v.includes(s.value) ? v.filter(x => x !== s.value) : [...v, s.value])}/>{s.label}</label>)}</div>{!servicosSelecionados.length && <p className="mt-1 text-xs text-yellow-200">Selecione ao menos um serviço.</p>}</div>}
                      {usaDocumentos && unico !== null && docsUnico?.leadId === unico && (
                        <div>
                          <Label className="text-gray-300">Documentos (pendentes do cliente já marcados)</Label>
                          <CampoDocumentos marcados={docsUnico.marcados} livre={docsUnico.livre} pendentes={docsLead.data?.[0]?.pendentes}
                            onChange={(marcados, livre) => setDocsUnico({ leadId: unico, marcados, livre })} />
                          {docsUnicoVazio && <p className="mt-1 text-xs text-yellow-200">Marque ao menos um documento.</p>}
                        </div>
                      )}
                      {usaDocumentos && unico === null && <p className="text-xs text-gray-300">Cada contato recebe a lista dos documentos pendentes dele.</p>}
                      {campos.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs text-yellow-200">Alguns destinatários não têm estes dados no cadastro. Informe para enviar:</p>
                          {campos.map((v) => v === "imovel" ? (
                            <div key={v}><Label className="text-gray-300">{VARIAVEIS_TEMPLATE.imovel}</Label>
                              <CampoImovel valor={extras.imovel ?? ""} onChange={(t) => setExtras((x) => ({ ...x, imovel: t }))} /></div>
                          ) : v === "documentos" ? (
                            <div key={v}><Label className="text-gray-300">Documentos (para quem não tem pendentes no checklist)</Label>
                              <CampoDocumentos marcados={docsGeral.marcados} livre={docsGeral.livre} onChange={(marcados, livre) => setDocsGeral({ marcados, livre })} /></div>
                          ) : (
                            <CampoTexto key={v} nome={v} valor={extras[v] ?? ""} onChange={(t) => setExtras((x) => ({ ...x, [v]: t }))} />
                          ))}
                        </div>
                      )}
                      <p className="text-xs text-gray-300">Prévia (como cada contato vai receber):</p>
                      <div className="max-h-48 overflow-y-auto space-y-2">
                        {(previa.data ?? []).slice(0, 20).map((p) => (
                          <div key={p.id} className="rounded bg-[#1A2332] p-2 text-xs text-gray-100 whitespace-pre-wrap">
                            <b className="text-[#C9A961]">{leads.find((l) => l.id === p.id)?.name}: </b>{p.texto}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <Button onClick={handleEnviar} disabled={enviandoLotes || selectedLeads.length === 0 || !mensagem.trim() || bloqueado} className="bg-green-600 hover:bg-green-700 text-white font-bold">
                    <Send className="h-4 w-4 mr-2" /> {enviandoLotes ? "Enviando..." : `Enviar para ${selectedLeads.length} contato${selectedLeads.length !== 1 ? "s" : ""}`}
                  </Button>
                </CardContent>
              </Card>}
            </div>
            {porApiOficial && <PainelCampanhasApiOficial iniciar={campanhaIniciada} />}
          </div>
        )}

        {/* Templates */}
        {activeTab === "templates" && (
          <div className="space-y-4">
            {role === "admin" && <CampanhasEAvisos />}
            {role === "admin" && <ModelosApiOficial />}
            {canal.data?.aviso && <p className="text-xs text-orange-200">{canal.data.aviso}</p>}
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-gray-300">Gerencie os modelos usados na aba Enviar Mensagem.</p>
              <Button onClick={() => setEditor({ nome: "", categoria: "", conteudo: "" })} className="bg-[#C9A961] text-[#1A2332] hover:bg-[#B8985A]"><Plus className="mr-2 h-4 w-4" />Novo template</Button>
            </div>
            {editor && (
              <Card className={cardCls}>
                <CardContent className="grid gap-3 p-5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><Label className="text-gray-300">Nome</Label><Input className={inputCls} value={editor.nome} onChange={e => setEditor({ ...editor, nome: e.target.value })} /></div>
                    <div><Label className="text-gray-300">Finalidade</Label><Input className={inputCls} value={editor.categoria} onChange={e => setEditor({ ...editor, categoria: e.target.value })} /></div>
                  </div>
                  <div><Label className="text-gray-300">Conteúdo</Label><textarea rows={7} className={`${inputCls} mt-1 w-full rounded-md px-3 py-2 text-sm`} value={editor.conteudo} onChange={e => setEditor({ ...editor, conteudo: e.target.value })} /></div>
                  <p className="whitespace-pre-wrap rounded bg-[#1A2332] p-3 text-xs text-gray-300"><b className="text-[#C9A961]">Prévia:</b><br />{editor.conteudo || "Digite o conteúdo do template."}</p>
                  {role === "admin" && (() => {
                    const ja = editor.id ? situacaoOficial.data?.find(x => x.templateId === editor.id) ?? null : null;
                    return (
                      <div className="space-y-2 rounded border border-[#C9A961]/20 bg-[#1A2332] p-3 text-xs text-gray-300">
                        <label className="flex items-start gap-2">
                          <input type="checkbox" className="mt-0.5" checked={!!editor.apiOficial} onChange={e => setEditor({ ...editor, apiOficial: e.target.checked ? { categoria: ja?.categoria ?? "MARKETING" } : undefined })} />
                          <span>Usar também em campanha pela API oficial (enviar para aprovação da Meta)</span>
                        </label>
                        {editor.apiOficial && <>
                          <div className="flex items-center gap-2"><span>Categoria na Meta:</span>
                            <select value={editor.apiOficial.categoria} onChange={e => setEditor({ ...editor, apiOficial: { categoria: e.target.value as "MARKETING" | "UTILITY" } })} className={`${inputCls} rounded-md px-2 py-1 text-xs`}>
                              <option value="MARKETING">Marketing (novidades, ofertas, convites)</option>
                              <option value="UTILITY">Utilidade (andamento de um atendimento já combinado)</option>
                            </select>
                          </div>
                          <p className="text-[11px] text-gray-400">As variáveis ({"{{nome}}"}, {"{{corretor}}"}…) viram {"{{1}}"}, {"{{2}}"}… na ordem em que aparecem; os exemplos que a Meta pede são preenchidos sozinhos. O texto não pode começar nem terminar com variável, e cada variável aparece uma vez.</p>
                        </>}
                        {ja && <p className="text-[11px] text-yellow-200">Já enviado como "{ja.nome}" ({ja.statusRotulo ?? "situação não consultada"}). Se mudar o texto e salvar com a opção marcada, ele vai de novo para aprovação da Meta (como nova versão); até a aprovação, a campanha usa o modelo já aprovado.</p>}
                      </div>
                    );
                  })()}
                  <div className="flex gap-2"><Button disabled={salvarTemplate.isPending || editor.nome.trim().length < 2 || editor.categoria.trim().length < 2 || editor.conteudo.trim().length < 2} onClick={() => salvarTemplate.mutate(editor)} className="bg-green-600 hover:bg-green-700"><Save className="mr-2 h-4 w-4" />Salvar</Button><Button variant="outline" onClick={() => setEditor(null)}>Cancelar</Button></div>
                </CardContent>
              </Card>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {templates.map((t) => (
                <Card key={t.id} className={cardCls}>
                  <CardContent className="p-5">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div><p className="text-sm font-bold text-white">{t.name}</p><span className="rounded bg-[#C9A961]/20 px-2 py-0.5 text-[10px] font-bold uppercase text-[#C9A961]">{t.category}</span></div>
                      <Button size="sm" variant="outline" className="border-[#C9A961] bg-transparent text-[#C9A961] hover:bg-[#C9A961] hover:text-[#1A2332]" onClick={() => { const o = oficialDoTemplate(t.id); setEditor({ ...(/^\d+$/.test(t.id) ? { id: Number(t.id) } : { slugPadrao: t.id }), nome: t.name, categoria: t.category, conteudo: t.body, ...(o ? { apiOficial: { categoria: o.categoria } } : {}) }); }}>Editar</Button>
                    </div>
                    <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-gray-400">{t.body}</p>
                    {(() => {
                      const o = oficialDoTemplate(t.id);
                      if (!o) return null;
                      return (
                        <div className="mt-3 rounded border border-[#C9A961]/20 bg-[#1A2332] p-2 text-[11px]">
                          <p>API oficial: <b className="text-white">{o.nome}</b> ·{" "}
                            <span className={o.status === "APPROVED" ? "text-green-300" : o.status === "REJECTED" ? "text-red-300" : "text-yellow-200"}>{o.statusRotulo ?? "situação não consultada"}</span></p>
                          {o.motivoRecusa && <p className="text-red-200">Motivo da recusa: {o.motivoRecusa}</p>}
                          {o.textoMudou && <p className="text-orange-200">O texto mudou depois do envio: abra "Editar", marque a opção da API oficial e salve para reenviar à aprovação.</p>}
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
