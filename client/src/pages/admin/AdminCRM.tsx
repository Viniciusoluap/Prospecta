import { useState } from "react";
import { Link, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/format";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Users, Plus, Search, Filter, Phone, Mail, MapPin,
  Thermometer, ArrowLeft, ArrowRight, Flame, Snowflake, Trash2, RotateCcw, CalendarDays
} from "lucide-react";
import { LEAD_SERVICE_LABELS, LEAD_SERVICE_PRIMARY_TYPES, type LeadServiceType } from "../../../../shared/lead-services";
import { LEAD_PIPELINE_STAGES, LEGACY_STAGE_LABELS, leadAceitaVencimento, type LeadPipelineStage } from "../../../../shared/lead-pipeline";
import { LEAD_TEMPERATURAS, LEAD_TEMPERATURA_CONFIG, leadTemperaturaRotulo, type LeadTemperatura } from "../../../../shared/lead-temperature";

const STAGES = LEAD_PIPELINE_STAGES;

const TEMP_COLORS: Record<string, string> = {
  cold: "text-blue-400",
  warm: "text-yellow-400",
  hot: "text-red-500",
  closed: "text-green-400",
};

const TEMP_ICONS: Record<string, React.ReactNode> = {
  cold: <Snowflake className="h-4 w-4" />,
  warm: <Thermometer className="h-4 w-4" />,
  hot: <Flame className="h-4 w-4" />,
  closed: <span aria-hidden="true">{LEAD_TEMPERATURA_CONFIG.closed.emoji}</span>,
};

const TEMP_LABELS: Record<string, string> = Object.fromEntries(
  LEAD_TEMPERATURAS.map(t => [t, LEAD_TEMPERATURA_CONFIG[t].label])
);

const NONE = "none";
const emptyLead = () => ({
  name: "", phone: "", email: "", cpf: "", address: "", neighborhood: "", city: "", state: "",
  notes: "", stage: "lead_new" as LeadPipelineStage, temperature: "cold" as LeadTemperatura, services: [] as LeadServiceType[],
  responsibleUserId: NONE, brokerId: NONE, negotiatedValue: null as number | null, simulationValue: 0, cardDueDate: "",
});

export default function AdminCRM() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const [filterStage, setFilterStage] = useState<string>("all");
  const [filterTemp, setFilterTemp] = useState<string>("all");
  const [filterResp, setFilterResp] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"pipeline" | "list">("pipeline");
  const [showDeleted, setShowDeleted] = useState(false);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  // EPIC-017 (stories 1.6/1.8): sem renda/tipo de renda; responsável e corretor
  // vêm dos usuários realmente cadastrados.
  const [newLead, setNewLead] = useState(emptyLead);
  const { data: assignment } = trpc.leads.assignmentOptions.useQuery(undefined, { enabled: (user?.role === "admin" || user?.role === "colaborador") });
  // Pedido de 25/10 (noite): sem o responsável legado (enum lead_responsible); só usuários reais.
  const responsibleName = (lead: { responsibleUserId?: number | null }) =>
    (lead.responsibleUserId && assignment?.responsibles.find(item => item.id === lead.responsibleUserId)?.name) || "Sem usuário";

  const { data: leads = [], refetch } = trpc.leads.list.useQuery({
    includeDeleted: showDeleted,
    stage: filterStage !== "all" ? filterStage : undefined,
    responsible: filterResp !== "all" ? filterResp : undefined,
    temperature: filterTemp !== "all" ? filterTemp : undefined,
  });

  const utils = trpc.useUtils();
  const softDelete = trpc.leads.softDelete.useMutation({
    onSuccess: async () => { toast.success("Lead arquivado. Os vínculos e históricos foram preservados."); await Promise.all([refetch(), utils.leads.stats.invalidate(), utils.whatsapp.leadsParaEnvio.invalidate()]); },
    onError: err => toast.error(err.message),
  });
  const restore = trpc.leads.restore.useMutation({
    onSuccess: async () => { toast.success("Lead recuperado."); await Promise.all([refetch(), utils.leads.stats.invalidate(), utils.whatsapp.leadsParaEnvio.invalidate()]); },
    onError: err => toast.error(err.message),
  });

  // Pedido de 23/10 (H3): exclusão definitiva de lead arquivado (só admin).
  const permanentDelete = trpc.leads.permanentDelete.useMutation({
    onSuccess: () => { toast.success("Lead excluído definitivamente."); refetch(); utils.leads.stats.invalidate(); utils.whatsapp.leadsParaEnvio.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const createMutation = trpc.leads.create.useMutation({
    onSuccess: () => {
      toast.success("Lead criado com sucesso!");
      setNewLeadOpen(false);
      setNewLead(emptyLead());
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });
  const updateDeadline = trpc.leads.update.useMutation({
    onSuccess: async () => { toast.success("Vencimento do card atualizado."); await refetch(); },
    onError: error => toast.error(error.message),
  });

  // Pedido de 11/11: seleção múltipla na Lista para excluir ou mudar de etapa vários leads de uma vez.
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [etapaEmLote, setEtapaEmLote] = useState<string>("");
  const [emLote, setEmLote] = useState(false);
  const moverEtapa = trpc.leads.update.useMutation();
  const arquivarLead = trpc.leads.softDelete.useMutation();

  const filtered = leads.filter(l =>
    !search || l.name.toLowerCase().includes(search.toLowerCase()) ||
    l.phone.includes(search) || (l.city || "").toLowerCase().includes(search.toLowerCase())
  );

  if (!(user?.role === "admin" || user?.role === "colaborador")) return null;

  const handleCreate = () => {
    if (!newLead.name) {
      toast.error("Nome é obrigatório");
      return;
    }
    createMutation.mutate({
      ...newLead,
      phone: newLead.phone || undefined,
      email: newLead.email || undefined,
      cpf: newLead.cpf || undefined,
      address: newLead.address || undefined,
      neighborhood: newLead.neighborhood || undefined,
      city: newLead.city || undefined,
      state: newLead.state || undefined,
      notes: newLead.notes || undefined,
      responsibleUserId: newLead.responsibleUserId === NONE ? null : Number(newLead.responsibleUserId),
      brokerId: newLead.brokerId === NONE ? null : Number(newLead.brokerId),
      cardDueDate: leadAceitaVencimento(newLead.stage) ? newLead.cardDueDate || null : null,
    } as any);
  };

  const toggleService = (service: LeadServiceType) => {
    setNewLead(current => ({
      ...current,
      services: current.services.includes(service)
        ? current.services.filter(item => item !== service)
        : [...current.services, service],
    }));
  };

  // só conta selecionado o que está visível na lista atual (filtros e busca)
  const selecionadosVisiveis = filtered.filter(l => selecionados.has(l.id) && !l.deletedAt);
  const ativosVisiveis = filtered.filter(l => !l.deletedAt);
  const todosMarcados = ativosVisiveis.length > 0 && ativosVisiveis.every(l => selecionados.has(l.id));
  const alternarSelecao = (id: number) => setSelecionados(atual => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    return novo;
  });
  const alternarTodos = () => setSelecionados(todosMarcados ? new Set() : new Set(ativosVisiveis.map(l => l.id)));
  const executarEmLote = async (acao: (lead: typeof leads[number]) => Promise<unknown>, rotuloOk: string) => {
    setEmLote(true);
    const falhas: string[] = [];
    let ok = 0;
    for (const lead of selecionadosVisiveis) {
      try { await acao(lead); ok++; }
      catch (error) { falhas.push(`${lead.name}: ${error instanceof Error ? error.message : "falha"}`); }
    }
    setEmLote(false);
    setSelecionados(new Set());
    await Promise.all([refetch(), utils.leads.stats.invalidate(), utils.whatsapp.leadsParaEnvio.invalidate()]);
    if (ok) toast.success(`${ok} lead(s) ${rotuloOk}.`);
    if (falhas.length) toast.error(`Não foi possível concluir ${falhas.length} lead(s): ${falhas.slice(0, 3).join("; ")}${falhas.length > 3 ? "…" : ""}`, { duration: 10000 });
  };
  const moverSelecionados = async () => {
    const destino = STAGES.find(s => s.key === etapaEmLote);
    if (!destino || !selecionadosVisiveis.length) return;
    if (!window.confirm(`Mover ${selecionadosVisiveis.length} lead(s) para "${destino.label}"?`)) return;
    await executarEmLote(lead => moverEtapa.mutateAsync({ id: lead.id, stage: destino.key as any }), `movido(s) para "${destino.label}"`);
    setEtapaEmLote("");
  };
  const excluirSelecionados = async () => {
    if (!selecionadosVisiveis.length) return;
    if (!window.confirm(`Excluir logicamente ${selecionadosVisiveis.length} lead(s)?\nOs registros vinculados e históricos serão preservados (podem ser recuperados em "Ver arquivados").`)) return;
    await executarEmLote(lead => arquivarLead.mutateAsync({ id: lead.id }), "arquivado(s)");
  };

  const getLeadsByStage = (stage: string) => filtered.filter(l => l.stage === stage)
    .sort((a, b) => (leadAceitaVencimento(stage)
      ? (a.cardDueDate || "9999-12-31").localeCompare(b.cardDueDate || "9999-12-31")
      : 0) || a.id - b.id);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const pendingClassification = filtered.filter(l => l.stageClassificationPending && !l.deletedAt);
  const excluirDefinitivamente = async (lead: typeof leads[number]) => {
    try {
      const ctx = await utils.leads.permanentDeletionContext.fetch({ id: lead.id });
      if (ctx.bloqueio) { toast.warning(ctx.bloqueio, { duration: 10000 }); return; }
      if (window.confirm(`Excluir DEFINITIVAMENTE o lead ${lead.name}?\n\nO lead, o histórico e os follow-ups serão apagados e não poderão ser recuperados.`)) {
        permanentDelete.mutate({ id: lead.id });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível verificar os vínculos deste lead.");
    }
  };
  const archiveLead = async (lead: typeof leads[number]) => {
    try {
      const links = await utils.leads.deletionContext.fetch({ id: lead.id });
      const details = `${links.services} serviço(s), ${links.projects} obra(s) e ${links.accounts} conta(s) vinculadas`;
      if (window.confirm(`Excluir logicamente o lead ${lead.name}?\n${details}. Os registros vinculados e históricos serão preservados.`)) {
        softDelete.mutate({ id: lead.id });
      }
    } catch (error) {
      toast.error("Não foi possível verificar os vínculos deste lead.");
    }
  };

  return (
    <div className={`${viewMode === "pipeline" ? "relative flex h-dvh flex-col overflow-x-hidden overflow-y-auto overscroll-none" : "min-h-screen overflow-x-clip"} bg-[#0F1419] text-gray-100`}>
      <div className="border-b border-white/10 bg-[#1A2332]">
        <div className="container mx-auto flex flex-col gap-4 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Link href="/admin">
              <Button variant="ghost" size="sm" className="w-fit text-gray-400 hover:text-white">
                <ArrowLeft className="h-4 w-4 mr-2" /> Admin
              </Button>
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <Users className="h-6 w-6 shrink-0 text-[#C9A961]" />
              <h1 className="truncate text-xl font-bold text-white">CRM — Pipeline de Leads</h1>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => { setShowDeleted(v => !v); setViewMode("list"); }}
              className="border-white/20 text-white">
              {showDeleted ? "Ocultar arquivados" : "Ver arquivados"}
            </Button>
            <Button
              variant={viewMode === "pipeline" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewMode("pipeline")}
              className={viewMode === "pipeline" ? "bg-[#C9A961] text-black" : "border-white/20 text-white"}
            >
              Pipeline
            </Button>
            <Button
              variant={viewMode === "list" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewMode("list")}
              className={viewMode === "list" ? "bg-[#C9A961] text-black" : "border-white/20 text-white"}
            >
              Lista
            </Button>
            <Dialog open={newLeadOpen} onOpenChange={setNewLeadOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="bg-[#C9A961] hover:bg-[#B8984E] text-black font-bold">
                  <Plus className="h-4 w-4 mr-2" /> Novo Lead
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-[#1A2332] border-[#C9A961]/30 text-white max-w-lg">
                <DialogHeader>
                  <DialogTitle className="text-[#C9A961]">Cadastrar Novo Lead</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="novo-lead-nome" className="text-gray-300">Nome *</Label>
                      <Input id="novo-lead-nome" type="text" value={newLead.name} onChange={e => setNewLead(p => ({ ...p, name: e.target.value }))}
                        placeholder="Nome completo" className="bg-white/10 border-white/20 text-white" />
                    </div>
                    <div>
                      <Label htmlFor="novo-lead-telefone" className="text-gray-300">Telefone</Label>
                      <Input id="novo-lead-telefone" type="tel" value={newLead.phone} onChange={e => setNewLead(p => ({ ...p, phone: e.target.value }))}
                        placeholder="(99) 99999-9999" className="bg-white/10 border-white/20 text-white" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="novo-lead-email" className="text-gray-300">Email</Label>
                      <Input id="novo-lead-email" type="email" value={newLead.email} onChange={e => setNewLead(p => ({ ...p, email: e.target.value }))}
                        placeholder="email@exemplo.com" className="bg-white/10 border-white/20 text-white" />
                    </div>
                    <div>
                      <Label htmlFor="novo-lead-cpf" className="text-gray-300">CPF</Label>
                      <Input id="novo-lead-cpf" type="text" inputMode="numeric" value={newLead.cpf} onChange={e => setNewLead(p => ({ ...p, cpf: e.target.value }))}
                        placeholder="000.000.000-00" maxLength={14} className="bg-white/10 border-white/20 text-white" />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="novo-lead-endereco" className="text-gray-300">Endereço</Label>
                    <Input id="novo-lead-endereco" type="text" value={newLead.address} onChange={e => setNewLead(p => ({ ...p, address: e.target.value }))}
                      placeholder="Rua, número, complemento" className="bg-white/10 border-white/20 text-white" />
                  </div>
                  <div className="grid grid-cols-[1fr_1fr_4rem] gap-3">
                    <div>
                      <Label htmlFor="novo-lead-bairro" className="text-gray-300">Bairro</Label>
                      <Input id="novo-lead-bairro" type="text" value={newLead.neighborhood} onChange={e => setNewLead(p => ({ ...p, neighborhood: e.target.value }))}
                        className="bg-white/10 border-white/20 text-white" />
                    </div>
                    <div>
                      <Label htmlFor="novo-lead-cidade" className="text-gray-300">Cidade</Label>
                      <Input id="novo-lead-cidade" type="text" value={newLead.city} onChange={e => setNewLead(p => ({ ...p, city: e.target.value }))}
                        placeholder="Imperatriz" className="bg-white/10 border-white/20 text-white" />
                    </div>
                    <div>
                      <Label htmlFor="novo-lead-uf" className="text-gray-300">UF</Label>
                      <Input id="novo-lead-uf" type="text" value={newLead.state} onChange={e => setNewLead(p => ({ ...p, state: e.target.value.toUpperCase() }))}
                        placeholder="MA" maxLength={2} className="bg-white/10 border-white/20 text-white" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="novo-lead-responsavel" className="text-gray-300">Responsável</Label>
                      <Select value={newLead.responsibleUserId} onValueChange={v => setNewLead(p => ({ ...p, responsibleUserId: v }))}>
                        <SelectTrigger id="novo-lead-responsavel" className="bg-white/10 border-white/20 text-white"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>Automático (por cidade)</SelectItem>
                          {assignment?.responsibles.map(item => (
                            <SelectItem key={item.id} value={String(item.id)}>{item.name || item.email}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="novo-lead-corretor" className="text-gray-300">Corretor</Label>
                      <Select value={newLead.brokerId} onValueChange={v => setNewLead(p => ({ ...p, brokerId: v }))}>
                        <SelectTrigger id="novo-lead-corretor" className="bg-white/10 border-white/20 text-white"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>Nenhum</SelectItem>
                          {assignment?.brokers.map(item => (
                            <SelectItem key={item.id} value={String(item.id)}>{item.name || item.email}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="novo-lead-temperatura" className="text-gray-300">Temperatura</Label>
                    <Select value={newLead.temperature} onValueChange={v => setNewLead(p => ({ ...p, temperature: v as LeadTemperatura }))}>
                      <SelectTrigger id="novo-lead-temperatura" className="bg-white/10 border-white/20 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_TEMPERATURAS.map(t => (
                          <SelectItem key={t} value={t}>{leadTemperaturaRotulo(t)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="novo-lead-estagio" className="text-gray-300">Estágio</Label>
                      <Select value={newLead.stage} onValueChange={v => setNewLead(p => ({ ...p, stage: v as LeadPipelineStage }))}>
                        <SelectTrigger id="novo-lead-estagio" className="bg-white/10 border-white/20 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {LEAD_PIPELINE_STAGES.map(etapa => (
                            <SelectItem key={etapa.key} value={etapa.key}>{etapa.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="novo-lead-negociado" className="text-gray-300">Valor negociado para venda (R$)</Label>
                      <CurrencyInput id="novo-lead-negociado" value={newLead.negotiatedValue ?? 0} onChange={value => setNewLead(current => ({ ...current, negotiatedValue: value || null }))} className="bg-white/10 border-white/20 text-white" />
                    </div><div>
                      <Label htmlFor="novo-lead-vgv" className="text-gray-300">VGV simulado (R$)</Label>
                      <CurrencyInput id="novo-lead-vgv" value={newLead.simulationValue}
                        onChange={value => setNewLead(current => ({ ...current, simulationValue: value }))}
                        className="bg-white/10 border-white/20 text-white" />
                    </div>
                  </div>
                  {leadAceitaVencimento(newLead.stage) && <div>
                    <Label htmlFor="novo-lead-vencimento" className="text-gray-300">Vencimento do card (opcional)</Label>
                    <Input id="novo-lead-vencimento" type="date" value={newLead.cardDueDate}
                      onChange={e => setNewLead(current => ({ ...current, cardDueDate: e.target.value }))}
                      className="bg-white/10 border-white/20 text-white" />
                  </div>}
                  <div>
                    <Label className="text-gray-300">Serviços solicitados</Label>
                    <p className="text-xs text-gray-400 mt-1">Selecione todos os serviços deste cliente. Os dados operacionais serão preenchidos no respectivo módulo.</p>
                    <div className="mt-2 grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                      {LEAD_SERVICE_PRIMARY_TYPES.map(service => {
                        const selected = newLead.services.includes(service);
                        return (
                          <button
                            key={service}
                            type="button"
                            onClick={() => toggleService(service)}
                            className={`rounded border px-2 py-2 text-left text-xs transition-colors ${selected ? "border-[#C9A961] bg-[#C9A961]/15 text-[#F4D37D]" : "border-white/15 bg-white/5 text-gray-300 hover:bg-white/10"}`}
                          >
                            {selected ? "✓ " : ""}{LEAD_SERVICE_LABELS[service]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="novo-lead-observacoes" className="text-gray-300">Observações</Label>
                    <Textarea id="novo-lead-observacoes" value={newLead.notes} onChange={e => setNewLead(p => ({ ...p, notes: e.target.value }))}
                      placeholder="Informações adicionais..." rows={3}
                      className="bg-white/10 border-white/20 text-white" />
                  </div>
                  <Button onClick={handleCreate} disabled={createMutation.isPending}
                    className="w-full bg-[#C9A961] hover:bg-[#B8984E] text-black font-bold">
                    {createMutation.isPending ? "Criando..." : "Criar Lead"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-4">
        <Button asChild variant="outline" className="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal border-[#C9A961]/40 bg-[#1A2332] px-4 py-3 text-left text-[#E6CA88] hover:bg-[#C9A961]/10 hover:text-[#E6CA88] sm:w-auto">
          <Link href="/admin/tarefas-agenda">
            <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Tarefas e Agendamentos</span>
            <ArrowRight className="ml-auto h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {/* Filters */}
      <div className="container mx-auto px-4 pb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Buscar lead..." className="pl-9 bg-[#1A2332] border-white/20 text-white" />
        </div>
        <Select value={filterStage} onValueChange={setFilterStage}>
          <SelectTrigger className="w-48 bg-[#1A2332] border-white/20 text-white">
            <SelectValue placeholder="Etapa" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as etapas</SelectItem>
            {STAGES.map(stage => <SelectItem key={stage.key} value={stage.key}>{stage.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterTemp} onValueChange={setFilterTemp}>
          <SelectTrigger className="w-36 bg-[#1A2332] border-white/20 text-white">
            <SelectValue placeholder="Temperatura" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="closed">Negócio fechado</SelectItem>
            <SelectItem value="hot">Quente</SelectItem>
            <SelectItem value="warm">Morno</SelectItem>
            <SelectItem value="cold">Frio</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterResp} onValueChange={setFilterResp}>
          <SelectTrigger className="w-36 bg-[#1A2332] border-white/20 text-white">
            <SelectValue placeholder="Responsável" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {assignment?.responsibles.map(item => (
              <SelectItem key={item.id} value={String(item.id)}>{item.name || item.email}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {pendingClassification.length > 0 && (
        <div className="container mx-auto px-4 pb-5">
          <Card className="border-amber-500/40 bg-amber-500/10 text-white">
            <CardContent className="p-4">
              <p className="font-semibold">{pendingClassification.length} lead(s) aguardam classificação na nova sequência</p>
              <p className="text-sm text-gray-300 mt-1">A etapa anterior foi preservada. Abra cada cadastro para selecionar a etapa correta.</p>
              <div className="flex flex-wrap gap-2 mt-3">
                {pendingClassification.map(lead => (
                  <Link key={lead.id} href={`/admin/crm/${lead.id}`}>
                    <Button variant="outline" size="sm" className="border-amber-500/40 text-white">
                      {lead.name} · {LEGACY_STAGE_LABELS[lead.legacyStage || lead.stage] || lead.legacyStage || lead.stage}
                    </Button>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Pipeline View */}
      {viewMode === "pipeline" && (
        <div className="container mx-auto flex min-h-[340px] flex-1 flex-col px-4 pb-3">
          {/* EPIC-023 (S-A): a página não rola; o trilho rola de lado e só os cartões rolam dentro de cada coluna. */}
          <div className="relative min-h-0 flex-1 touch-pan-x overflow-x-auto overflow-y-hidden overscroll-contain">
            <div className="flex h-full min-w-max gap-4">
              {STAGES.map(stage => {
                const stageLeads = getLeadsByStage(stage.key).filter(lead => !lead.stageClassificationPending && !lead.deletedAt);
                return (
                  <div key={stage.key} className="flex h-full w-64 flex-shrink-0 flex-col">
                    <div className="flex items-center gap-2 mb-3">
                      <div className={`h-3 w-3 rounded-full ${stage.color}`} />
                      <span className="text-sm font-medium text-gray-300">{stage.label}</span>
                      <span className="ml-auto bg-white/10 text-gray-400 text-xs rounded-full px-2 py-0.5">
                        {stageLeads.length}
                      </span>
                    </div>
                    {/* Sem touch-action aqui: o arrasto de lado que começa em cima de um cartão precisa chegar ao trilho (revisão do Codex, PR #222). */}
                    <div className="relative min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-y-contain pb-2 pr-1">
                      {stageLeads.map(lead => (
                          <Card key={lead.id} onClick={() => navigate(`/admin/crm/${lead.id}`)} className="bg-[#1A2332] border-white/10 hover:border-[#C9A961]/50 cursor-pointer transition-all">
                            <CardContent className="p-3 space-y-2">
                              <div className="flex items-start justify-between">
                                <p className="text-sm font-medium text-white leading-tight">
                                  {lead.name}
                                </p>
                                <span className={`flex items-center gap-1 ${TEMP_COLORS[lead.temperature]}`}>
                                  {TEMP_ICONS[lead.temperature]}
                                </span>
                              </div>
                              {lead.phone && (
                                <div className="flex items-center gap-1 text-xs text-gray-400">
                                  <Phone className="h-3 w-3" /> {lead.phone}
                                </div>
                              )}
                              {lead.city && (
                                <div className="flex items-center gap-1 text-xs text-gray-400">
                                  <MapPin className="h-3 w-3" /> {lead.city}
                                </div>
                              )}
                              <div className="flex items-center justify-between">
                                <Badge variant="outline" className="text-xs border-white/20 text-gray-400">
                                  {responsibleName(lead)}
                                </Badge>
                                {lead.income && (
                                  <span className="text-xs text-[#C9A961]">
                                    {formatCurrency(Number(lead.income))}
                                  </span>
                                )}
                              </div>
                              {leadAceitaVencimento(lead.stage) && <div className="flex items-center justify-end gap-1 text-xs" onClick={event => event.stopPropagation()}>
                                <CalendarDays className="h-3 w-3 text-[#E6CA88]" aria-hidden="true" />
                                <label className={lead.cardDueDate ? lead.cardDueDate < today ? "text-red-300" : lead.cardDueDate === today ? "text-amber-200" : "text-gray-200" : "text-gray-400"}>
                                  <span className="sr-only">Vencimento do card de {lead.name}</span>
                                  <input type="date" aria-label={`Vencimento do card de ${lead.name}`}
                                    value={lead.cardDueDate || ""} disabled={updateDeadline.isPending}
                                    onClick={event => event.stopPropagation()}
                                    onChange={event => updateDeadline.mutate({ id: lead.id, cardDueDate: event.target.value || null })}
                                    className="max-w-[134px] bg-transparent text-inherit [color-scheme:dark]" />
                                  {lead.cardDueDate && <span className="sr-only">{lead.cardDueDate < today ? "Vencido" : lead.cardDueDate === today ? "Vence hoje" : "Futuro"}</span>}
                                </label>
                              </div>}
                            </CardContent>
                          </Card>
                      ))}
                      {stageLeads.length === 0 && (
                        <div className="text-center text-gray-300 text-xs py-4">Nenhum lead</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* List View */}
      {viewMode === "list" && (
        <div className="container mx-auto px-4 pb-8">
          {selecionadosVisiveis.length > 0 && (
            <div role="region" aria-label="Ações em lote" className="mb-3 flex flex-wrap items-center gap-3 rounded border border-[#C9A961]/40 bg-[#1A2332] p-3 text-sm">
              <span className="font-semibold text-[#C9A961]">{selecionadosVisiveis.length} selecionado(s)</span>
              <Select value={etapaEmLote} onValueChange={setEtapaEmLote}>
                <SelectTrigger aria-label="Etapa de destino" className="w-56 bg-[#0F1419] border-white/20 text-white"><SelectValue placeholder="Mover para a etapa…" /></SelectTrigger>
                <SelectContent>{STAGES.map(stage => <SelectItem key={stage.key} value={stage.key}>{stage.label}</SelectItem>)}</SelectContent>
              </Select>
              <Button size="sm" className="bg-[#C9A961] text-black hover:bg-[#C9A961]/90" disabled={!etapaEmLote || emLote} onClick={() => void moverSelecionados()}>
                Mover selecionados
              </Button>
              <Button size="sm" variant="outline" className="text-red-300 border-red-400/40" disabled={emLote} onClick={() => void excluirSelecionados()}>
                <Trash2 className="h-4 w-4 mr-1" /> Excluir selecionados
              </Button>
              <Button size="sm" variant="ghost" className="text-gray-300" disabled={emLote} onClick={() => setSelecionados(new Set())}>Limpar seleção</Button>
              {emLote && <span className="text-gray-400">Processando…</span>}
            </div>
          )}
          <Card className="bg-[#1A2332] border-white/10 text-gray-100">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="w-10 p-4">
                      <input type="checkbox" aria-label="Selecionar todos os leads da lista" className="h-4 w-4 accent-[#C9A961]"
                        checked={todosMarcados} disabled={!ativosVisiveis.length || emLote} onChange={alternarTodos} />
                    </th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">CLIENTE</th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">CONTATO</th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">CIDADE</th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">ESTÁGIO</th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">TEMP.</th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">RESP.</th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">RENDA</th>
                    <th className="text-left p-4 text-xs text-gray-400 font-medium">AÇÕES</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(lead => {
                    const stage = STAGES.find(s => s.key === lead.stage);
                    return (
                      <tr key={lead.id}
                        onClick={() => navigate(`/admin/crm/${lead.id}`)}
                        className={`border-b border-white/5 hover:bg-white/5 cursor-pointer transition-colors ${selecionados.has(lead.id) ? "bg-[#C9A961]/10" : ""}`}>
                        <td className="w-10 p-4" onClick={e => e.stopPropagation()}>
                          {!lead.deletedAt && (
                            <input type="checkbox" aria-label={`Selecionar ${lead.name}`} className="h-4 w-4 accent-[#C9A961]"
                              checked={selecionados.has(lead.id)} disabled={emLote} onChange={() => alternarSelecao(lead.id)} />
                          )}
                        </td>
                        <td className="p-4 text-white font-medium">
                          {lead.name}
                        </td>
                        <td className="p-4 text-gray-400 text-sm">{lead.phone}</td>
                        <td className="p-4 text-gray-400 text-sm">{lead.city || "—"}</td>
                        <td className="p-4">
                          {(stage || lead.stageClassificationPending) && (
                            <div className="flex items-center gap-2">
                              <div className={`h-2 w-2 rounded-full ${stage?.color || "bg-amber-500"}`} />
                              <span className="text-xs text-gray-300">{lead.stageClassificationPending ? `Classificar: ${LEGACY_STAGE_LABELS[lead.legacyStage || lead.stage] || lead.legacyStage || lead.stage}` : stage?.label}</span>
                            </div>
                          )}
                        </td>
                        <td className="p-4">
                          <span className={`flex items-center gap-1 text-xs ${TEMP_COLORS[lead.temperature]}`}>
                            {TEMP_ICONS[lead.temperature]}
                            {TEMP_LABELS[lead.temperature]}
                          </span>
                        </td>
                        <td className="p-4 text-gray-400 text-sm">{responsibleName(lead)}</td>
                        <td className="p-4 text-[#C9A961] text-sm">
                          {lead.income ? formatCurrency(Number(lead.income)) : "—"}
                        </td>
                        <td className="p-4">
                          {lead.deletedAt ? (
                            <div className="flex flex-wrap gap-2">
                            <Button variant="outline" size="sm" className="text-white border-white/20" disabled={restore.isPending}
                              onClick={e => { e.stopPropagation(); restore.mutate({ id: lead.id }); }} aria-label={`Recuperar ${lead.name}`}>
                              <RotateCcw className="h-4 w-4 mr-1" /> Recuperar
                            </Button>
                            {user?.role === "admin" && (
                              <Button variant="outline" size="sm" className="text-red-300 border-red-400/40 hover:bg-red-500/10" disabled={permanentDelete.isPending}
                                onClick={e => { e.stopPropagation(); excluirDefinitivamente(lead); }} aria-label={`Excluir definitivamente ${lead.name}`}>
                                <Trash2 className="h-4 w-4 mr-1" /> Excluir definitivamente
                              </Button>
                            )}
                            </div>
                          ) : (
                            <Button variant="outline" size="sm" className="text-red-300 border-red-400/30" disabled={softDelete.isPending}
                              onClick={e => { e.stopPropagation(); archiveLead(lead); }} aria-label={`Excluir ${lead.name}`}>
                              <Trash2 className="h-4 w-4 mr-1" /> Excluir
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-gray-400">
                        Nenhum lead encontrado
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
