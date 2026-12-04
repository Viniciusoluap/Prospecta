import { useState } from "react";
import { campoDataHoraImperatriz, formatarDataHoraImperatriz, instanteDeCampoDataHora } from "@shared/datas";
import { OPCOES_FILTRO_TAREFA, passaFiltroTarefa, tarefaAtrasada, type FiltroStatusTarefa } from "@shared/tarefas-filtro";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckSquare,
  Plus,
  Clock,
  AlertTriangle,
  User,
  Pencil,
  Trash2,
} from "lucide-react";

const PRIORITY_COLORS: Record<string, string> = {
  low: "bg-gray-500",
  medium: "bg-blue-500",
  high: "bg-orange-500",
  critical: "bg-red-500",
};

const PRIORITY_LABELS: Record<string, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
  critical: "Crítica",
};

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-500",
  in_progress: "bg-blue-500",
  done: "bg-green-500",
  cancelled: "bg-gray-500",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendente",
  in_progress: "Em Andamento",
  done: "Concluída",
  cancelled: "Cancelada",
};

/** EPIC-033 S-3 (B1): o prazo da tarefa tem hora; mostra data e hora no relógio de Imperatriz. */
function formatDate(d: string | Date | null | undefined) {
  if (!d) return null;
  return formatarDataHoraImperatriz(d) || null;
}

export default function AdminTarefas({
  embedded = false,
}: { embedded?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  // abertura padrão: só atrasadas e as que vencem hoje; o link da Agenda (#tarefa-ID) mostra todas para achar a tarefa
  const [filterStatus, setFilterStatus] = useState<FiltroStatusTarefa>(() =>
    typeof window !== "undefined" && window.location.hash.startsWith("#tarefa-") ? "all" : "atrasadas_e_hoje");
  const [filterResp, setFilterResp] = useState("all");
  const [form, setForm] = useState({
    title: "",
    description: "",
    assignedTo: "",
    priority: "medium" as any,
    dueAt: "",
    slaHours: "",
    status: "pending" as "pending" | "in_progress" | "done" | "cancelled",
    relatedType: "none",
    relatedId: "none",
  });

  const { data: allTasks = [], refetch } = trpc.tasks.list.useQuery();
  // Responsáveis: apenas administradores e colaboradores ativos, carregados do banco.
  const { data: assignableUsers = [] } = trpc.tasks.assignableUsers.useQuery();
  // Leads elegíveis para vínculo: exclui excluídos/rejeitados.
  const { data: leads = [] } = trpc.tasks.leadOptions.useQuery();
  const { data: projects = [] } = trpc.construction.allProjects.useQuery();
  const tasks = allTasks.filter(task =>
    passaFiltroTarefa(task, filterStatus) &&
    (filterResp === "all" || task.assignedTo === filterResp)
  );

  const defaultAssignee = () => (assignableUsers[0] ? String(assignableUsers[0].id) : "");
  // EPIC-033 S-4 (C9): só manda o vínculo quando ele mudou na edição (lead/obra ou "Tarefa avulsa").
  const [vinculoOriginal, setVinculoOriginal] = useState({ relatedType: "none", relatedId: "none" });
  const vinculoEditado = () => {
    if (form.relatedType === vinculoOriginal.relatedType && form.relatedId === vinculoOriginal.relatedId) return {};
    if (form.relatedType !== "lead" && form.relatedType !== "obra") return { relatedType: null, relatedId: null };
    return { relatedType: form.relatedType as "lead" | "obra", relatedId: Number(form.relatedId) };
  };
  const resetForm = () => {
    setEditingId(null);
    setForm({ title: "", description: "", assignedTo: defaultAssignee(), priority: "medium", dueAt: "", slaHours: "", status: "pending", relatedType: "none", relatedId: "none" });
  };
  const editTask = (task: (typeof allTasks)[number]) => {
    setEditingId(task.id);
    // O responsável é persistido pelo nome; localizamos o usuário ativo correspondente
    // para pré-selecionar o combo (pode ficar em branco se o nome não bater mais
    // com nenhum admin/colaborador ativo — a UI então pede uma nova seleção real).
    // EPIC-033 S-6b (E5): tarefa nova guarda também o id do responsável — ele vale primeiro (renomear não perde o vínculo).
    const currentAssignee = (task.assignedUserId ? assignableUsers.find(u => u.id === task.assignedUserId) : undefined)
      ?? assignableUsers.find(u => u.name === task.assignedTo);
    setForm({
      title: task.title, description: task.description || "",
      assignedTo: currentAssignee ? String(currentAssignee.id) : "",
      priority: task.priority, dueAt: campoDataHoraImperatriz(task.dueAt),
      slaHours: task.slaHours ? String(task.slaHours) : "", status: task.status,
      relatedType: task.relatedType || "none", relatedId: task.relatedId ? String(task.relatedId) : "none",
    });
    setVinculoOriginal({ relatedType: task.relatedType || "none", relatedId: task.relatedId ? String(task.relatedId) : "none" });
    setOpen(true);
  };

  const createMutation = trpc.tasks.create.useMutation({
    onSuccess: () => {
      toast.success("Tarefa criada!");
      refetch();
      setOpen(false);
      resetForm();
    },
    onError: e => toast.error(e.message),
  });

  const updateMutation = trpc.tasks.update.useMutation({
    onSuccess: () => {
      refetch();
      setOpen(false);
      resetForm();
    },
    onError: e => toast.error(e.message),
  });
  const deleteMutation = trpc.tasks.delete.useMutation({
    onSuccess: () => { toast.success("Tarefa excluída"); setDeletingId(null); refetch(); },
    onError: e => toast.error(e.message),
  });

  const pending = allTasks.filter(t => t.status === "pending").length;
  const inProgress = allTasks.filter(t => t.status === "in_progress").length;
  const overdue = allTasks.filter(t => tarefaAtrasada(t)).length;

  return (
    <div
      className={
        embedded ? "text-white" : "min-h-screen bg-[#1A2332] text-white"
      }
    >
      {!embedded && (
        <div className="bg-[#0F1923] border-b border-[#C9A961]/20 px-6 py-4">
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/admin">
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-gray-400 hover:text-white"
                >
                  <ArrowLeft className="h-5 w-5" />
                </Button>
              </Link>
              <div>
                <h1 className="text-2xl font-bold text-[#C9A961]">
                  Tarefas & SLA
                </h1>
                <p className="text-gray-400 text-sm">
                  Controle de demandas internas
                </p>
              </div>
            </div>
            <Button onClick={() => { resetForm(); setOpen(true); }} className="bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold">
              <Plus className="h-4 w-4 mr-2" /> Nova Tarefa
            </Button>
          </div>
        </div>
      )}
            <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) resetForm(); }}>
              <DialogContent className="bg-[#1A2332] border-[#C9A961]/20 text-white">
                <DialogHeader>
                  <DialogTitle className="text-[#C9A961]">
                    {editingId ? "Editar Tarefa" : "Criar Tarefa"}
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <div>
                    <Label className="text-gray-300">Título</Label>
                    <Input
                      value={form.title}
                      onChange={e =>
                        setForm(f => ({ ...f, title: e.target.value }))
                      }
                      className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-gray-300">Descrição</Label>
                    <Textarea
                      value={form.description}
                      onChange={e =>
                        setForm(f => ({ ...f, description: e.target.value }))
                      }
                      className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      rows={3}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-gray-300">Responsável</Label>
                      <Select
                        value={form.assignedTo}
                        onValueChange={v =>
                          setForm(f => ({ ...f, assignedTo: v }))
                        }
                      >
                        <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue placeholder="Selecione um responsável" />
                        </SelectTrigger>
                        <SelectContent>
                          {assignableUsers.map(user => (
                            <SelectItem key={user.id} value={String(user.id)}>
                              {user.name || `Usuário #${user.id}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-gray-300">Prioridade</Label>
                      <Select
                        value={form.priority}
                        onValueChange={v =>
                          setForm(f => ({ ...f, priority: v }))
                        }
                      >
                        <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">Baixa (SLA 24h)</SelectItem>
                          <SelectItem value="medium">Média (SLA 6h)</SelectItem>
                          <SelectItem value="high">Alta (SLA 2h)</SelectItem>
                          <SelectItem value="critical">
                            Crítica (imediato)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-gray-300">Prazo</Label>
                      <Input
                        type="datetime-local"
                        value={form.dueAt}
                        onChange={e =>
                          setForm(f => ({ ...f, dueAt: e.target.value }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div><Label className="text-gray-200">Status</Label><Select value={form.status} onValueChange={value => setForm(f => ({ ...f, status: value as typeof f.status }))}><SelectTrigger className="bg-[#2C3E50] text-white mt-1"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
                    <div><Label className="text-gray-200">Vincular a</Label><Select value={form.relatedType} onValueChange={value => setForm(f => ({ ...f, relatedType: value, relatedId: "none" }))}><SelectTrigger className="bg-[#2C3E50] text-white mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Tarefa avulsa</SelectItem><SelectItem value="lead">Lead / cliente</SelectItem><SelectItem value="obra">Obra</SelectItem></SelectContent></Select></div>
                  </div>
                  {/* EPIC-033 S-4 (C9): o vínculo também pode ser corrigido na edição. Decisão do dono (04/12): o SLA é editável. */}
                  <div><Label htmlFor="tarefa-sla" className="text-gray-200">SLA (horas)</Label><Input id="tarefa-sla" type="number" min={1} max={720} step={1} inputMode="numeric" placeholder="Sem SLA" value={form.slaHours} onChange={e => setForm(f => ({ ...f, slaHours: e.target.value }))} className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1" /></div>
                  {(form.relatedType === "lead" || form.relatedType === "obra") && <div><Label className="text-gray-200">Registro vinculado</Label><Select value={form.relatedId} onValueChange={value => setForm(f => ({ ...f, relatedId: value }))}><SelectTrigger className="bg-[#2C3E50] text-white mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent><SelectItem value="none">Selecione</SelectItem>{form.relatedType === "lead" ? leads.map(lead => <SelectItem key={lead.id} value={String(lead.id)}>{lead.name} (#{lead.id})</SelectItem>) : projects.map(project => <SelectItem key={project.id} value={String(project.id)}>{project.title} (#{project.id})</SelectItem>)}</SelectContent></Select></div>}
                  <Button
                    onClick={() => editingId
                      ? updateMutation.mutate({ id: editingId, title: form.title, description: form.description, assignedTo: Number(form.assignedTo), priority: form.priority, status: form.status, dueAt: form.dueAt || null, slaHours: form.slaHours ? Math.round(Number(form.slaHours)) : null, ...vinculoEditado() })
                      : (() => {
                        // EPIC-033 S-7c (N-6): prazo inválido vira aviso na tela, em vez de erro solto no clique.
                        let dueAt: Date | null;
                        try { dueAt = instanteDeCampoDataHora(form.dueAt); }
                        catch { toast.error("Prazo inválido. Confira a data e a hora."); return; }
                        createMutation.mutate({ title: form.title, description: form.description, assignedTo: Number(form.assignedTo), priority: form.priority, status: form.status, dueAt: dueAt ?? undefined, slaHours: form.slaHours ? Math.round(Number(form.slaHours)) : null, relatedType: form.relatedType === "none" ? undefined : form.relatedType as "lead" | "obra", relatedId: form.relatedId === "none" ? undefined : Number(form.relatedId) });
                      })()
                    }
                    disabled={createMutation.isPending || updateMutation.isPending || form.title.trim().length < 2 || !form.assignedTo || ((form.relatedType === "lead" || form.relatedType === "obra") && form.relatedId === "none")}
                    className="w-full bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold"
                  >
                    {editingId ? "Salvar Tarefa" : "Criar Tarefa"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
            <AlertDialog open={deletingId !== null} onOpenChange={value => { if (!value) setDeletingId(null); }}><AlertDialogContent className="bg-[#1A2332] text-white border-[#C9A961]/40"><AlertDialogHeader><AlertDialogTitle>Excluir tarefa?</AlertDialogTitle><AlertDialogDescription className="text-gray-300">Esta tarefa será removida da lista.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel className="text-[#1A2332]">Cancelar</AlertDialogCancel><AlertDialogAction className="bg-red-700 hover:bg-red-800" onClick={() => { if (deletingId !== null) deleteMutation.mutate({ id: deletingId }); }}>Excluir</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>

      <div
        className={
          embedded ? "space-y-6" : "max-w-7xl mx-auto px-6 py-6 space-y-6"
        }
      >
        {embedded && (
          <div className="flex justify-end">
            <Button onClick={() => { resetForm(); setOpen(true); }} className="bg-[#C9A961] text-[#1A2332] hover:bg-[#B8985A] font-bold">
              <Plus className="h-4 w-4 mr-2" /> Nova Tarefa
            </Button>
          </div>
        )}
        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          <Card className="bg-[#2C3E50] border-yellow-500/30 text-gray-100">
            <CardContent className="pt-4 pb-4 flex items-center gap-3">
              <Clock className="h-6 w-6 text-yellow-400" />
              <div>
                <p className="text-gray-300 text-xs">Pendentes</p>
                <p className="text-2xl font-bold text-yellow-400">{pending}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="bg-[#2C3E50] border-blue-500/30 text-gray-100">
            <CardContent className="pt-4 pb-4 flex items-center gap-3">
              <CheckSquare className="h-6 w-6 text-blue-400" />
              <div>
                <p className="text-gray-300 text-xs">Em Andamento</p>
                <p className="text-2xl font-bold text-blue-400">{inProgress}</p>
              </div>
            </CardContent>
          </Card>
          <Card
            className={`bg-[#2C3E50] ${overdue > 0 ? "border-red-500/30" : "border-gray-500/30"}`}
          >
            <CardContent className="pt-4 pb-4 flex items-center gap-3">
              <AlertTriangle
                className={`h-6 w-6 ${overdue > 0 ? "text-red-400" : "text-gray-300"}`}
              />
              <div>
                <p className="text-gray-300 text-xs">Atrasadas</p>
                <p
                  className={`text-2xl font-bold ${overdue > 0 ? "text-red-400" : "text-gray-300"}`}
                >
                  {overdue}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex gap-3">
          <Select value={filterStatus} onValueChange={v => setFilterStatus(v as FiltroStatusTarefa)}>
            <SelectTrigger aria-label="Filtrar por status" className="w-48 bg-[#2C3E50] border-[#C9A961]/30 text-white">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              {OPCOES_FILTRO_TAREFA.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterResp} onValueChange={setFilterResp}>
            <SelectTrigger className="w-40 bg-[#2C3E50] border-[#C9A961]/30 text-white">
              <SelectValue placeholder="Responsável" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {Array.from(new Set(assignableUsers.map(u => u.name).filter((n): n is string => Boolean(n)))).map(name => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Tasks List */}
        {tasks.length === 0 ? (
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-gray-100">
            <CardContent className="py-12 text-center text-gray-400">
              <CheckSquare className="h-12 w-12 mx-auto mb-3 opacity-20" />
              <p>{filterStatus === "atrasadas_e_hoje" ? "Nenhuma tarefa atrasada ou com prazo hoje. Use o filtro para ver as futuras, as concluídas ou todas." : "Nenhuma tarefa encontrada"}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {tasks.map((task: any) => {
              const isOverdue = tarefaAtrasada(task);
              return (
                <Card
                  key={task.id}
                  id={`tarefa-${task.id}`}
                  className={`bg-[#2C3E50] ${isOverdue ? "border-red-500/50" : "border-[#C9A961]/20"}`}
                >
                  <CardContent className="py-4 px-4">
                    <div className="flex items-start gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-white">
                            {task.title}
                          </span>
                          <Badge
                            className={`${PRIORITY_COLORS[task.priority] || "bg-gray-500"} text-white text-xs`}
                          >
                            {PRIORITY_LABELS[task.priority] || task.priority}
                          </Badge>
                          <Badge
                            className={`${STATUS_COLORS[task.status] || "bg-gray-500"} text-white text-xs`}
                          >
                            {STATUS_LABELS[task.status] || task.status}
                          </Badge>
                          {isOverdue && (
                            <Badge className="bg-red-600 text-white text-xs">
                              ATRASADA
                            </Badge>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-sm text-gray-300 mt-1">
                            {task.description}
                          </p>
                        )}
                        <div className="flex items-center gap-4 mt-2 text-xs text-gray-400">
                          <span className="flex items-center gap-1">
                            <User className="h-3 w-3" /> {task.assignedTo}
                          </span>
                          {task.responsavelSemUsuario && (
                            <span className="text-amber-300" title="O responsável desta tarefa não corresponde a nenhum usuário ativo: a cobrança automática não chega a essa pessoa. Se a tarefa estiver ligada a um cliente do CRM, a cobrança vai para o responsável do cartão desse cliente. Clique em Editar e escolha o responsável.">
                              Responsável sem usuário ativo — edite e escolha
                            </span>
                          )}
                          {task.dueAt && (
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" /> Prazo:{" "}
                              {formatDate(task.dueAt)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" aria-label={`Editar tarefa ${task.title}`} onClick={() => editTask(task)} className="text-white"><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" aria-label={`Excluir tarefa ${task.title}`} onClick={() => setDeletingId(task.id)} className="text-red-300"><Trash2 className="h-4 w-4" /></Button>
                        {task.status === "pending" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              updateMutation.mutate({
                                id: task.id,
                                status: "in_progress",
                              })
                            }
                            className="bg-blue-600 hover:bg-blue-700 text-white h-7 text-xs"
                          >
                            Iniciar
                          </Button>
                        )}
                        {task.status === "in_progress" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              updateMutation.mutate({
                                id: task.id,
                                status: "done",
                              })
                            }
                            className="bg-green-600 hover:bg-green-700 text-white h-7 text-xs"
                          >
                            Concluir
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
