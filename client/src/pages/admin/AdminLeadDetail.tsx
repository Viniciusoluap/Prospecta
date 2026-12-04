import { useState, useEffect } from "react";
import { Link, useLocation, useParams } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { parsePermissions } from "@shared/admin-permissions";
import { podeAcessarModulo } from "@shared/perfis-acesso";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { formatCurrency } from "@/lib/format";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  ArrowLeft, User, Phone, Mail, MapPin, Flame, Snowflake, Thermometer,
  FileText, MessageSquare, ChevronRight, Clock,
  Building2, DollarSign, Calculator, AlertCircle, Plus, Edit, Trash2, RotateCcw, Copy
} from "lucide-react";
import { AdminPortalLeadPanel } from "@/components/admin/AdminPortalLeadPanel";
import { LeadDocuments } from "@/components/LeadDocuments";
import { LEAD_SERVICE_LABELS, LEAD_SERVICE_MODULE_ROUTES, LEAD_SERVICE_PRIMARY_TYPES, type LeadServiceType } from "../../../../shared/lead-services";
import { LEAD_PIPELINE_STAGES, LEGACY_STAGE_LABELS, leadAceitaVencimento } from "../../../../shared/lead-pipeline";
import { LEAD_TEMPERATURAS, LEAD_TEMPERATURA_CONFIG, leadTemperaturaRotulo } from "../../../../shared/lead-temperature";
import { rotulo } from "@shared/rotulos";
import { textoConfirmacaoDuplicar } from "@shared/lead-duplicar";
import { LEAD_INTERESSES, LEAD_INTERESSE_ROTULO, leadFgtsRotulo, leadInteresseRotulo } from "@shared/lead-fgts-interesse";

const STAGES = LEAD_PIPELINE_STAGES;
const STAGE_COLORS: Record<string, string> = Object.fromEntries(STAGES.map(stage => [stage.key, stage.color]));

const ACTIVITY_ICONS: Record<string, React.ReactNode> = {
  message: <MessageSquare className="h-4 w-4" />,
  call: <Phone className="h-4 w-4" />,
  document: <FileText className="h-4 w-4" />,
  status_change: <ChevronRight className="h-4 w-4" />,
  note: <Edit className="h-4 w-4" />,
  handoff: <User className="h-4 w-4" />,
  follow_up: <Clock className="h-4 w-4" />,
};

function formatCurrencyBR(value: number | string | null | undefined) {
  if (!value) return "—";
  const num = typeof value === "string" ? parseFloat(value) : value;
  return formatCurrency(num);
}

function formatDate(dateStr: string | Date | null | undefined) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export default function AdminLeadDetail() {
  const [, navigate] = useLocation();
  const params = useParams<{ id: string }>();
  const leadId = parseInt(params.id || "0");

  const [addActivityOpen, setAddActivityOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [activityForm, setActivityForm] = useState({ type: "note", description: "" });
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [serviceType, setServiceType] = useState<LeadServiceType>("obra_cliente");

  const utils = trpc.useUtils();
  const { data: lead, refetch, error: erroLead } = trpc.leads.getById.useQuery({ id: leadId }, {
    enabled: !!leadId,
    // EPIC-033 S-4 (C8): lead inexistente não fica tentando de novo (nem "Carregando..." para sempre).
    retry: (tentativas, erro) => erro.data?.code !== "NOT_FOUND" && tentativas < 2,
  });
  const { data: services = [], refetch: refetchServices } = trpc.leadServices.listByLead.useQuery({ leadId }, { enabled: !!leadId });
  // EPIC-017 (stories 1.6/1.8): responsável e corretor são usuários reais.
  const { data: assignment } = trpc.leads.assignmentOptions.useQuery();
  // Só admin ou colaborador com o módulo BPO acessa o BPO. EPIC-033 S-7c (NOVO-4): sem o módulo a consulta nem é feita
  // (antes era feita, recusada pelo servidor e deixava erro no console); o quadro simplesmente não aparece.
  const { user } = useAuth();
  const podeVerBpo = !!user && podeAcessarModulo(
    { perfil: user.role, ativo: user.active !== false, permissoes: parsePermissions(user.permissions) },
    "bpo",
  );
  const bpoResumo = trpc.bpo.clientes.resumoPorLead.useQuery({ leadId }, { enabled: !!leadId && podeVerBpo, retry: false });
  const { data: deletionContext } = trpc.leads.deletionContext.useQuery({ id: leadId }, { enabled: deleteOpen && !!leadId });

  // Lote 23/10, etapa 6: "Duplicar lead" abre o lead novo.
  const duplicateMutation = trpc.leads.duplicate.useMutation({
    onSuccess: r => { toast.success(`Lead duplicado: nº ${r.id} com ${r.documentos} documento(s). Serviços não foram copiados.`); navigate(`/admin/crm/${r.id}`); },
    onError: e => toast.error(e.message),
  });
  const deleteMutation = trpc.leads.softDelete.useMutation({
    onSuccess: () => { toast.success("Lead excluído com possibilidade de recuperação."); utils.whatsapp.leadsParaEnvio.invalidate(); navigate("/admin/crm"); },
    onError: error => toast.error(error.message),
  });
  const restoreMutation = trpc.leads.restore.useMutation({
    onSuccess: () => { toast.success("Lead recuperado."); refetch(); utils.whatsapp.leadsParaEnvio.invalidate(); },
    onError: error => toast.error(error.message),
  });

  useEffect(() => {
    if (lead && Object.keys(editForm).length === 0) {
      setEditForm({
        name: lead.name, phone: lead.phone, email: lead.email || "",
        cpf: lead.cpf || "", address: lead.address || "", neighborhood: lead.neighborhood || "",
        city: lead.city || "", state: lead.state || "",
        responsibleUserId: lead.responsibleUserId ? String(lead.responsibleUserId) : "none",
        brokerId: lead.brokerId ? String(lead.brokerId) : "none",
        income: lead.income || "", fgts: lead.fgts == null ? "none" : lead.fgts ? "sim" : "nao",
        pisFgts: lead.pisFgts || "", hasSpouse: lead.hasSpouse || false,
        spouseName: lead.spouseName || "", incomeComposition: lead.incomeComposition || false,
        cpfStatus: lead.cpfStatus || "unknown",
        temperature: lead.temperature || "cold",
        stage: lead.stage,
        cardDueDate: leadAceitaVencimento(lead.stage) ? lead.cardDueDate || "" : "",
        notes: lead.notes || "", adminNotes: lead.adminNotes || "",
        negotiatedValue: lead.negotiatedValue || "", simulationValue: lead.simulationValue || "", approvedValue: lead.approvedValue || "",
        interest: lead.interest ?? "none", type: lead.type || "new_lead",
      });
    }
  }, [lead]);

  const updateMutation = trpc.leads.update.useMutation({
    onSuccess: () => { toast.success("Lead atualizado!"); setEditForm({}); refetch(); setEditOpen(false); },
    onError: (e) => toast.error(e.message),
  });

  const addActivityMutation = trpc.leads.addActivity.useMutation({
    onSuccess: () => { toast.success("Atividade registrada!"); refetch(); setAddActivityOpen(false); setActivityForm({ type: "note", description: "" }); },
    onError: (e) => toast.error(e.message),
  });

  const createServiceMutation = trpc.leadServices.create.useMutation({
    onSuccess: () => { toast.success("Serviço criado e sincronizado automaticamente."); refetchServices(); },
    onError: (error) => toast.error(error.message),
  });
  const updateServiceStatusMutation = trpc.leadServices.setStatus.useMutation({ onSuccess: r => { const c = r.conclusao; if (c && (c.estado === "cancelado" || c.estado === "sem_registro")) toast.warning(c.mensagem); else toast.success(c?.mensagem ?? "Status do serviço atualizado."); refetchServices(); }, onError: error => toast.error(error.message) });
  const removeServiceMutation = trpc.leadServices.remove.useMutation({ onSuccess: () => { toast.success("Serviço excluído do lead."); refetchServices(); }, onError: error => toast.error(error.message) });

  const handleAdvanceStage = () => {
    if (!lead) return;
    const currentIdx = STAGES.findIndex(s => s.key === lead.stage);
    if (currentIdx >= 0 && currentIdx < STAGES.length - 1) {
      const nextStage = STAGES[currentIdx + 1].key;
      updateMutation.mutate({ id: leadId, stage: nextStage as any });
    }
  };

  // 80% rule calculator
  const income = parseFloat(editForm.income || lead?.income || "0");
  const spouseIncome = 0; // Could be extended
  const totalIncome = income + spouseIncome;
  const maxMonthlyPayment = totalIncome * 0.3; // 30% of income (Caixa rule)
  const estimatedFinancing = maxMonthlyPayment * 360 / 1.5; // rough estimate
  const rule80Value = estimatedFinancing / 0.8;

  if (!lead) {
    // EPIC-033 S-4 (C8): lead inexistente/excluído ou falha ao carregar mostra o motivo e o caminho de volta.
    if (erroLead || !leadId) {
      return (
        <div className="min-h-screen bg-[#1A2332] flex flex-col items-center justify-center gap-4 text-gray-100">
          <p className="text-white">{erroLead?.data?.code === "NOT_FOUND" || !leadId ? "Lead não encontrado." : `Não foi possível carregar o lead: ${erroLead?.message}`}</p>
          <Link href="/admin/crm"><Button variant="outline" className="text-white"><ArrowLeft className="mr-2 h-4 w-4" />Voltar ao CRM</Button></Link>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-[#1A2332] flex items-center justify-center text-gray-100">
        <div className="text-white">Carregando...</div>
      </div>
    );
  }

  // Pedido de 25/10 (noite): o responsável legado (enum lead_responsible) não aparece mais; só usuários reais.
  const responsibleName = lead.responsibleUserId
    ? assignment?.responsibles.find(item => item.id === lead.responsibleUserId)?.name || `Usuário #${lead.responsibleUserId} (inativo)`
    : "Sem usuário";
  const brokerName = lead.brokerId ? assignment?.brokers.find(item => item.id === lead.brokerId)?.name || `Corretor #${lead.brokerId}` : "Nenhum";
  const currentStageIdx = STAGES.findIndex(s => s.key === lead.stage);
  const canAdvance = !lead.deletedAt && currentStageIdx >= 0 && currentStageIdx < STAGES.length - 1;

  return (
    <div className="min-h-screen bg-[#1A2332] text-white">
      {/* Header */}
      <div className="bg-[#0F1923] border-b border-[#C9A961]/20 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Link href="/admin/crm">
              <Button variant="ghost" size="icon" className="w-fit text-gray-400 hover:text-white">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-[#C9A961] break-words">
                {lead.temperature === "closed" && <span className="mr-2" title="Negócio fechado">{LEAD_TEMPERATURA_CONFIG.closed.emoji}</span>}
                {lead.name}
              </h1>
              <div className="flex flex-wrap items-center gap-3 mt-1">
                <Badge className={`${STAGE_COLORS[lead.stage] || "bg-gray-500"} text-white text-xs`}>
                  {STAGES.find(s => s.key === lead.stage)?.label || LEGACY_STAGE_LABELS[lead.stage] || lead.stage}
                </Badge>
                <span className="text-gray-400 text-sm">Lead #{lead.id}</span>
                {lead.stageClassificationPending && <Badge className="bg-amber-700 text-white">Classificação pendente: {LEGACY_STAGE_LABELS[lead.legacyStage || lead.stage] || lead.stage}</Badge>}
                {lead.deletedAt && <Badge className="bg-red-700 text-white">Excluído</Badge>}
                {lead.duplicatedFromLeadId && <Link href={`/admin/crm/${lead.duplicatedFromLeadId}`}><Badge className="bg-slate-600 text-white underline">Duplicado do lead #{lead.duplicatedFromLeadId}</Badge></Link>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!lead.deletedAt && (
              <Button
                variant="outline"
                className="text-[#C9A961] border-[#C9A961]/40"
                disabled={duplicateMutation.isPending}
                onClick={() => { if (window.confirm(textoConfirmacaoDuplicar(lead.name))) duplicateMutation.mutate({ id: leadId }); }}
              >
                <Copy className="h-4 w-4 mr-2" />{duplicateMutation.isPending ? "Duplicando…" : "Duplicar lead"}
              </Button>
            )}
            {lead.deletedAt ? (
              <Button onClick={() => restoreMutation.mutate({ id: leadId })} disabled={restoreMutation.isPending} variant="outline" className="text-white border-white/40"><RotateCcw className="h-4 w-4 mr-2" />Recuperar lead</Button>
            ) : (
              <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <DialogTrigger asChild><Button variant="outline" className="text-red-300 border-red-500/40"><Trash2 className="h-4 w-4 mr-2" />Excluir lead</Button></DialogTrigger>
                <DialogContent className="bg-[#1A2332] text-white border-[#C9A961]/30">
                  <DialogHeader><DialogTitle>Confirmar exclusão de {lead.name}?</DialogTitle></DialogHeader>
                  <p className="text-sm text-gray-300">O lead sairá do CRM. Serviços, contas e obras vinculados serão preservados; um administrador poderá recuperar o cadastro.</p>
                  {deletionContext && <p className="text-sm text-amber-300">Vínculos encontrados: {deletionContext.services} serviços, {deletionContext.accounts} contas, {deletionContext.projects} obras.</p>}
                  <Button disabled={!deletionContext || deleteMutation.isPending} onClick={() => deleteMutation.mutate({ id: leadId })} className="bg-red-700 hover:bg-red-800 text-white">Confirmar exclusão</Button>
                </DialogContent>
              </Dialog>
            )}
            {canAdvance && (
              <Button
                onClick={handleAdvanceStage}
                disabled={updateMutation.isPending}
                className="bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold"
              >
                <ChevronRight className="h-4 w-4 mr-1" />
                Avançar Etapa
              </Button>
            )}
            {!lead.deletedAt && <Dialog open={editOpen} onOpenChange={setEditOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="border-[#C9A961]/30 text-[#C9A961] hover:bg-[#2C3E50]">
                  <Edit className="h-4 w-4 mr-2" />
                  Editar
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-[#1A2332] border-[#C9A961]/20 text-white max-w-2xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="text-[#C9A961]">Editar Lead</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-gray-300">Nome</Label>
                      <Input value={editForm.name || ""} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                    <div>
                      <Label className="text-gray-300">Telefone</Label>
                      <Input value={editForm.phone || ""} onChange={e => setEditForm(f => ({ ...f, phone: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                    <div>
                      <Label className="text-gray-300">Email</Label>
                      <Input value={editForm.email || ""} onChange={e => setEditForm(f => ({ ...f, email: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                    <div>
                      <Label className="text-gray-300">CPF</Label>
                      <Input value={editForm.cpf || ""} maxLength={14} onChange={e => setEditForm(f => ({ ...f, cpf: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                    <div className="col-span-2">
                      <Label className="text-gray-300">Endereço</Label>
                      <Input value={editForm.address || ""} onChange={e => setEditForm(f => ({ ...f, address: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                    <div>
                      <Label className="text-gray-300">Bairro</Label>
                      <Input value={editForm.neighborhood || ""} onChange={e => setEditForm(f => ({ ...f, neighborhood: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                    <div className="grid grid-cols-[1fr_4rem] gap-2">
                      <div>
                        <Label className="text-gray-300">Cidade</Label>
                        <Input value={editForm.city || ""} onChange={e => setEditForm(f => ({ ...f, city: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                      </div>
                      <div>
                        <Label className="text-gray-300">UF</Label>
                        <Input value={editForm.state || ""} maxLength={2} onChange={e => setEditForm(f => ({ ...f, state: e.target.value.toUpperCase() }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                      </div>
                    </div>
                    <div>
                      <Label className="text-gray-300">Temperatura</Label>
                      <Select value={editForm.temperature} onValueChange={v => setEditForm(f => ({ ...f, temperature: v }))}>
                        <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {LEAD_TEMPERATURAS.map(t => (
                            <SelectItem key={t} value={t}>{leadTemperaturaRotulo(t)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-gray-300">Responsável</Label>
                      <Select value={editForm.responsibleUserId} onValueChange={v => setEditForm(f => ({ ...f, responsibleUserId: v }))}>
                        <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sem usuário</SelectItem>
                          {assignment?.responsibles.map(item => (
                            <SelectItem key={item.id} value={String(item.id)}>{item.name || item.email}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-gray-300">Corretor</Label>
                      <Select value={editForm.brokerId} onValueChange={v => setEditForm(f => ({ ...f, brokerId: v }))}>
                        <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Nenhum</SelectItem>
                          {assignment?.brokers.map(item => (
                            <SelectItem key={item.id} value={String(item.id)}>{item.name || item.email}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-gray-300">Estágio</Label>
                      <Select value={STAGES.some(s => s.key === editForm.stage) ? editForm.stage : undefined} onValueChange={v => setEditForm(f => ({ ...f, stage: v }))}>
                        <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue placeholder={lead.stageClassificationPending ? "Classificar etapa comercial" : "Selecione"} />
                        </SelectTrigger>
                        <SelectContent>
                          {STAGES.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    {leadAceitaVencimento(editForm.stage) && <div>
                      <Label className="text-gray-300" htmlFor="card-due-date">Vencimento deste card</Label>
                      <Input id="card-due-date" type="date" value={editForm.cardDueDate || ""}
                        onChange={e => setEditForm(f => ({ ...f, cardDueDate: e.target.value }))}
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1 [color-scheme:dark]" />
                    </div>}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-gray-300" htmlFor="lead-fgts">FGTS</Label>
                        <Select value={editForm.fgts || "none"} onValueChange={v => setEditForm(f => ({ ...f, fgts: v }))}>
                          <SelectTrigger id="lead-fgts" className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Não informado</SelectItem>
                            <SelectItem value="sim">Sim</SelectItem>
                            <SelectItem value="nao">Não</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-gray-300" htmlFor="lead-interesse">Interesse</Label>
                        <Select value={editForm.interest || "none"} onValueChange={v => setEditForm(f => ({ ...f, interest: v }))}>
                          <SelectTrigger id="lead-interesse" className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Não informado</SelectItem>
                            {LEAD_INTERESSES.map(i => <SelectItem key={i} value={i}>{LEAD_INTERESSE_ROTULO[i]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div>
                      <Label className="text-gray-300">Valor negociado para venda (R$)</Label>
                      <CurrencyInput value={Number(editForm.negotiatedValue || 0)} onChange={v => setEditForm(f => ({ ...f, negotiatedValue: v ? String(v) : "" }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div><div>
                      <Label className="text-gray-300">VGV simulado (R$)</Label>
                      <CurrencyInput value={editForm.simulationValue ? Number(editForm.simulationValue) : 0} onChange={v => setEditForm(f => ({ ...f, simulationValue: v ? String(v) : "" }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                    <div>
                      <Label className="text-gray-300">Valor financiado aprovado (R$)</Label>
                      <CurrencyInput value={editForm.approvedValue ? Number(editForm.approvedValue) : 0} onChange={v => setEditForm(f => ({ ...f, approvedValue: v ? String(v) : "" }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" />
                    </div>
                  </div>
                  <div>
                    <Label className="text-gray-300">Notas Internas (admin)</Label>
                    <Textarea value={editForm.adminNotes || ""} onChange={e => setEditForm(f => ({ ...f, adminNotes: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" rows={3} />
                  </div>
                  <Button
                    onClick={() => {
                      // Renda saiu do formulário (story 1.6); o valor legado não é reenviado.
                      const { income: _income, responsibleUserId, brokerId, fgts, interest, ...form } = editForm;
                      updateMutation.mutate({
                        id: leadId, ...form,
                        cardDueDate: leadAceitaVencimento(editForm.stage) ? editForm.cardDueDate || null : null,
                        stage: STAGES.some(s => s.key === editForm.stage) ? editForm.stage : undefined,
                        responsibleUserId: responsibleUserId && responsibleUserId !== "none" ? Number(responsibleUserId) : null,
                        brokerId: brokerId && brokerId !== "none" ? Number(brokerId) : null,
                        negotiatedValue: editForm.negotiatedValue ? Number(editForm.negotiatedValue) : null,
                        // EPIC-033 S-4 (C6): valor apagado na tela vai como null (grava vazio); vazio que já era vazio não mexe em nada.
                        simulationValue: editForm.simulationValue ? parseFloat(editForm.simulationValue) : lead.simulationValue ? null : undefined,
                        approvedValue: editForm.approvedValue ? parseFloat(editForm.approvedValue) : lead.approvedValue ? null : undefined,
                        fgts: fgts === "sim" ? true : fgts === "nao" ? false : null,
                        interest: LEAD_INTERESSES.includes(interest) ? interest : null,
                      });
                    }}
                    disabled={updateMutation.isPending}
                    className="w-full bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold"
                  >
                    Salvar Alterações
                  </Button>
                </div>
              </DialogContent>
            </Dialog>}
          </div>
        </div>
      </div>

      {/* Pipeline Progress */}
      <div className="bg-[#0F1923] border-b border-[#C9A961]/10 px-6 py-3 overflow-x-auto">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-1 min-w-max">
            {STAGES.map((stage, idx) => (
              <div key={stage.key} className="flex items-center gap-1">
                <button
                  onClick={() => !lead.deletedAt && updateMutation.mutate({ id: leadId, stage: stage.key })}
                  disabled={!!lead.deletedAt}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    idx <= currentStageIdx
                      ? `${STAGE_COLORS[stage.key]} text-white`
                      : "bg-[#2C3E50] text-gray-400"
                  }`}
                >
                  {stage.label}
                </button>
                {idx < STAGES.length - 1 && (
                  <ChevronRight className={`h-3 w-3 ${idx < currentStageIdx ? "text-[#C9A961]" : "text-gray-200"}`} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column — Lead Data */}
        <div className="lg:col-span-1 space-y-4">
          {/* Personal Info */}
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-[#C9A961] text-sm flex items-center gap-2">
                <User className="h-4 w-4" /> Dados Pessoais
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <InfoRow label="Nome" value={lead.name} />
              <InfoRow label="Telefone" value={lead.phone} icon={<Phone className="h-3 w-3" />} />
              {/* Pedido de 25/10: abre o chat deste lead na Central WhatsApp (aba Conversas). */}
              {lead.phone && (
                <Link href={`/admin/whatsapp?aba=conversas&numero=${lead.phone.replace(/\D/g, "")}`}>
                  <Button size="sm" variant="outline" className="h-7 text-xs border-green-500/40 text-green-300 mt-1">Conversa no WhatsApp</Button>
                </Link>
              )}
              {/* Pedido de 25/10 (noite): quanto este cliente já pagou na conta (BPO, só admin). */}
              {bpoResumo.data && bpoResumo.data.clientes.length > 0 && (
                <div className="rounded border border-[#C9A961]/20 px-2 py-1 text-xs text-gray-200">
                  BPO: recebido <span className="text-green-300 font-bold">{formatCurrency(bpoResumo.data.totalRecebido)}</span>
                  {bpoResumo.data.totalEmAberto > 0 && <> · em aberto <span className="text-yellow-200 font-bold">{formatCurrency(bpoResumo.data.totalEmAberto)}</span></>}
                </div>
              )}
              <InfoRow label="Email" value={lead.email} icon={<Mail className="h-3 w-3" />} />
              <InfoRow label="CPF" value={lead.cpf} />
              <InfoRow label="Endereço" value={[lead.address, lead.neighborhood].filter(Boolean).join(", ") || null} icon={<MapPin className="h-3 w-3" />} />
              <InfoRow label="Cidade" value={`${lead.city || "—"}${lead.state ? `/${lead.state}` : ""}`} icon={<MapPin className="h-3 w-3" />} />
              <InfoRow label="Temperatura" value={leadTemperaturaRotulo(lead.temperature)} />
              <InfoRow label="Responsável" value={responsibleName} />
              <InfoRow label="Corretor" value={brokerName} />
              <InfoRow label="Canal de Origem" value={lead.sourceChannel} />
              <InfoRow label="Cidade Origem" value={lead.sourceCity} />
            </CardContent>
          </Card>

          {/* Financial Info */}
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-[#C9A961] text-sm flex items-center gap-2">
                <DollarSign className="h-4 w-4" /> Dados Financeiros
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <InfoRow label="Renda" value={formatCurrencyBR(lead.income)} />
              <InfoRow label="FGTS" value={leadFgtsRotulo(lead)} />
              <InfoRow label="PIS/FGTS" value={lead.pisFgts} />
              <InfoRow label="Cônjuge" value={lead.hasSpouse ? `Sim — ${lead.spouseName || ""}` : "Não"} />
              <InfoRow label="Composição de Renda" value={lead.incomeComposition ? "Sim" : "Não"} />
              <InfoRow label="CPF Status" value={lead.cpfStatus === "clean" ? "Limpo" : lead.cpfStatus === "restricted" ? "Restrito" : "Desconhecido"} />
              <InfoRow label="Interesse" value={leadInteresseRotulo(lead.interest)} />
              <Separator className="bg-[#C9A961]/20" />
              <InfoRow label="Valor negociado para venda" value={formatCurrencyBR(lead.negotiatedValue)} />
              <InfoRow label="VGV simulado" value={formatCurrencyBR(lead.simulationValue)} highlight />
              <InfoRow label="Valor financiado aprovado" value={formatCurrencyBR(lead.approvedValue)} highlight />
              {leadAceitaVencimento(lead.stage) && <InfoRow label="Vencimento do card" value={lead.cardDueDate ? lead.cardDueDate.split("-").reverse().join("/") : "Sem data"} />}
            </CardContent>
          </Card>

          {/* 80% Rule Calculator */}
          {income > 0 && (
            <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-white">
              <CardHeader className="pb-3">
                <CardTitle className="text-[#C9A961] text-sm flex items-center gap-2">
                  <Calculator className="h-4 w-4" /> Regra dos 80%
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="p-3 bg-[#1A2332] rounded-lg space-y-2">
                  <InfoRow label="Renda Total" value={formatCurrencyBR(totalIncome)} />
                  <InfoRow label="Parcela Máx (30%)" value={formatCurrencyBR(maxMonthlyPayment)} />
                  <InfoRow label="Financiamento Est." value={formatCurrencyBR(estimatedFinancing)} />
                  <Separator className="bg-[#C9A961]/20" />
                  <div className="flex justify-between font-bold text-[#C9A961]">
                    <span>Imóvel Máx (÷0,8):</span>
                    <span>{formatCurrencyBR(rule80Value)}</span>
                  </div>
                </div>
                <p className="text-gray-400 text-xs">* Estimativa. Banco financia até 80% do menor valor (avaliação ou compra)</p>
              </CardContent>
            </Card>
          )}

          {/* Admin Notes */}
          {lead.adminNotes && (
            <Card className="bg-[#2C3E50] border-yellow-500/30 text-gray-100">
              <CardHeader className="pb-3">
                <CardTitle className="text-yellow-400 text-sm flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" /> Notas Internas
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-300 text-sm whitespace-pre-wrap">{lead.adminNotes}</p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column — Timeline + Documents */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-white">
            <CardHeader className="pb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="text-[#C9A961] text-sm flex items-center gap-2">
                  <Building2 className="h-4 w-4" /> Serviços do cliente
                </CardTitle>
                <p className="mt-1 text-xs text-gray-300">Cada serviço é independente e pode ser ligado ao módulo operacional correspondente.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Select value={serviceType} onValueChange={value => setServiceType(value as LeadServiceType)}>
                  <SelectTrigger className="w-48 h-8 bg-[#1A2332] border-white/20 text-white text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LEAD_SERVICE_PRIMARY_TYPES.map(type => <SelectItem key={type} value={type}>{LEAD_SERVICE_LABELS[type]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button size="sm" onClick={() => createServiceMutation.mutate({ leadId, serviceType })} disabled={createServiceMutation.isPending} className="bg-[#C9A961] text-black hover:bg-[#B8985A]">
                  <Plus className="h-3 w-3 mr-1" /> Vincular
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {services.length === 0 ? (
                <p className="text-sm text-gray-400">Nenhum serviço vinculado. Cadastre o serviço antes de iniciar o processo operacional.</p>
              ) : (
                <div className="space-y-2">
                  {services.map(service => (
                    <div key={service.id} className="rounded-lg border border-white/10 bg-[#1A2332] px-3 py-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">{LEAD_SERVICE_LABELS[service.serviceType as LeadServiceType] || service.serviceType}</p>
                        <p className="text-xs text-gray-300 break-words">{service.operationalRecordId ? `Processo vinculado em ${service.operationalModule}` : `Aguardando configuração em ${service.operationalModule || "CRM"}`}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {service.operationalModule && LEAD_SERVICE_MODULE_ROUTES[service.operationalModule] && <Link href={LEAD_SERVICE_MODULE_ROUTES[service.operationalModule]} className="rounded border border-[#C9A961]/50 px-2 py-1 text-xs text-[#E6CA88]">Abrir módulo</Link>}
                        <Badge className={service.status === "completed" ? "bg-green-700" : service.status === "cancelled" ? "bg-red-700" : "bg-teal-600"}>{service.status === "completed" ? "Concluído" : service.status === "cancelled" ? "Cancelado" : "Em andamento"}</Badge>
                        {service.status !== "completed" && <Button size="sm" variant="outline" className="h-7 border-green-600/50 text-green-300" onClick={() => updateServiceStatusMutation.mutate({ id: service.id, status: "completed" })}>Concluir</Button>}
                        <Button size="sm" variant="outline" className="h-7 border-red-600/50 text-red-300" onClick={() => { if (window.confirm("Excluir este serviço do lead? O processo operacional existente não será excluído.")) removeServiceMutation.mutate({ id: service.id }); }}>Excluir</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          {/* Documentos privados vinculados ao cadastro do cliente */}
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-white">
            <CardHeader><CardTitle className="text-[#C9A961] text-sm">Documentos</CardTitle></CardHeader>
            <CardContent><LeadDocuments leadId={leadId} admin /></CardContent>
          </Card>

          {/* Activity Timeline */}
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-white">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-[#C9A961] text-sm flex items-center gap-2">
                <MessageSquare className="h-4 w-4" /> Timeline de Atividades
              </CardTitle>
              <Dialog open={addActivityOpen} onOpenChange={setAddActivityOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline" className="border-[#C9A961]/30 text-[#C9A961] hover:bg-[#1A2332] h-7">
                    <Plus className="h-3 w-3 mr-1" /> Registrar
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-[#1A2332] border-[#C9A961]/20 text-white">
                  <DialogHeader>
                    <DialogTitle className="text-[#C9A961]">Registrar Atividade</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <div>
                      <Label className="text-gray-300">Tipo</Label>
                      <Select value={activityForm.type} onValueChange={v => setActivityForm(f => ({ ...f, type: v }))}>
                        <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="message">Mensagem</SelectItem>
                          <SelectItem value="call">Ligação</SelectItem>
                          <SelectItem value="document">Documento</SelectItem>
                          <SelectItem value="note">Nota interna</SelectItem>
                          <SelectItem value="handoff">Repasse</SelectItem>
                          <SelectItem value="follow_up">Follow-up</SelectItem>
                          <SelectItem value="status_change">Mudança de status</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-gray-300">Descrição</Label>
                      <Textarea
                        value={activityForm.description}
                        onChange={e => setActivityForm(f => ({ ...f, description: e.target.value }))}
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                        rows={3}
                        placeholder="Descreva o que aconteceu..."
                      />
                    </div>
                    <Button
                      onClick={() => addActivityMutation.mutate({ leadId, type: activityForm.type as any, description: activityForm.description })}
                      disabled={addActivityMutation.isPending || !activityForm.description}
                      className="w-full bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold"
                    >
                      Registrar
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {lead.activities && lead.activities.length > 0 ? (
                <div className="space-y-3">
                  {lead.activities.map((activity: any) => (
                    <div key={activity.id} className="flex gap-3 p-3 rounded-lg bg-[#1A2332]">
                      <div className="mt-0.5 text-[#C9A961]">
                        {ACTIVITY_ICONS[activity.type] || <MessageSquare className="h-4 w-4" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#C9A961] font-medium uppercase">{rotulo(activity.type)}</span>
                          <span className="text-xs text-gray-400 whitespace-nowrap">{formatDate(activity.createdAt)}</span>
                        </div>
                        <p className="text-sm text-gray-300 mt-1 whitespace-pre-wrap">{activity.description}</p>
                        {activity.performedBy && (
                          <span className="text-xs text-gray-400 mt-1">— {activity.performedBy}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400">
                  <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Nenhuma atividade registrada</p>
                </div>
              )}
            </CardContent>
          </Card>

          <AdminPortalLeadPanel leadId={leadId} defaultEmail={lead.email} />

          {/* Notes */}
          {lead.notes && (
            <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-white">
              <CardHeader className="pb-3">
                <CardTitle className="text-[#C9A961] text-sm">Observações do Lead</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-gray-300 text-sm whitespace-pre-wrap">{lead.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value, icon, highlight }: { label: string; value?: string | null; icon?: React.ReactNode; highlight?: boolean }) {
  return (
    <div className="flex justify-between items-start gap-2">
      <span className="text-gray-300 shrink-0">{label}:</span>
      <span className={`font-medium text-right ${highlight ? "text-[#C9A961]" : "text-gray-200"} flex items-center gap-1`}>
        {icon} {value || "—"}
      </span>
    </div>
  );
}
