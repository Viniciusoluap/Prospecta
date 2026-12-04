import { AcoesExcluir } from "@/components/AcoesExcluir";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Building2, ChevronLeft, ChevronRight, Pencil, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { LinkedServiceQueue } from "./LinkedServiceQueue";
import { EtapasProcesso, FinanceiroRegularizacaoTabela } from "@/components/regularizacao/ProcessoRegularizacao";
import { STATUS_PROCESSO, paginarProcessos, rotuloStatusProcesso, type StatusProcesso } from "@shared/financeiro/regularizacao";

// EPIC-020 Lote 6 (30): Status do Processo com 3 opções, independente das etapas.
const STATUSES = STATUS_PROCESSO;
type Status = StatusProcesso;

// EPIC-017 (story 1.3): processos nascem do vínculo no CRM; aqui o profissional
// completa apenas os dados técnicos. Cliente e telefone vêm do lead.
const EMPTY_FORM = {
  clientName: "",
  clientPhone: "",
  type: "",
  address: "",
  registration: "",
  registryOffice: "",
  responsible: "",
  serviceValue: "0",
  expectedEndAt: "",
  description: "",
};

function currency(value: string | null) {
  return formatCurrency(Number(value ?? 0));
}

export default function AdminRegularizacoes() {
  const [filter, setFilter] = useState<Status | "all">("all");
  const [page, setPage] = useState(1);
  const [confirmDefaultTarget, setConfirmDefaultTarget] = useState<{ id: number; nome: string }>();
  const [selectedId, setSelectedId] = useState<number>();
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const listQuery = trpc.regularizacao.list.useQuery(filter === "all" ? undefined : { status: filter });
  const indicatorsQuery = trpc.regularizacao.indicadores.useQuery();
  const detailQuery = trpc.regularizacao.get.useQuery(
    { id: selectedId ?? 0 },
    { enabled: Boolean(selectedId) },
  );
  const utils = trpc.useUtils();

  const refresh = async () => {
    await Promise.all([
      utils.regularizacao.list.invalidate(),
      utils.regularizacao.indicadores.invalidate(),
      utils.regularizacao.get.invalidate(),
    ]);
  };

  const removeMutation = trpc.regularizacao.remove.useMutation();
  const updateMutation = trpc.regularizacao.update.useMutation({
    onSuccess: async () => { toast.success("Processo atualizado"); setEditOpen(false); await refresh(); },
    onError: error => toast.error(error.message),
  });

  const defaultMutation = trpc.regularizacao.financeiro.gerarValorPadrao.useMutation({
    onSuccess: async () => { setConfirmDefaultTarget(undefined); toast.success("Valores previstos preenchidos. Você pode editá-los normalmente."); await refresh(); },
    onError: (error, input) => {
      if (error.data?.code === "CONFLICT") setConfirmDefaultTarget({ id: input.regularizacaoId, nome: utils.regularizacao.get.getData({ id: input.regularizacaoId })?.clientName ?? "Processo selecionado" });
      else toast.error(error.message);
    },
  });
  const records = listQuery.data ?? [];
  const { paginaAtual, totalPaginas, registros: pageRecords } = paginarProcessos(records, page);
  useEffect(() => {
    if (!listQuery.isFetching) setPage(paginaAtual);
  }, [paginaAtual, listQuery.isFetching]);
  const selected = detailQuery.data;

  return (
    <div className="min-h-screen bg-[#1A2332] text-white">
      <header className="border-b border-[#C9A961]/20 bg-[#0F1923] px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Link href="/admin"><Button variant="ghost" className="w-fit gap-2 text-gray-200 hover:text-white"><ArrowLeft className="h-4 w-4" />Voltar</Button></Link>
            <div className="min-w-0"><h1 className="text-2xl font-bold text-[#C9A961]">Regularizações</h1><p className="text-sm text-gray-400">Processos imobiliários, etapas e financeiro</p></div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <LinkedServiceQueue module="regularizacoes" title="Regularizações" onRecordsCreated={() => void refresh()} />
        <p className="rounded-md border border-white/10 bg-[#243345] p-3 text-sm text-gray-200">
          Novos processos nascem do CRM: no cadastro do lead, vincule o serviço “Regularização imobiliária”.
          O processo aparece aqui com os dados do cliente, puxados do cadastro do lead.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Metric label="Valor contratado" value={indicatorsQuery.data ? formatCurrency(indicatorsQuery.data.contratado / 100) : "—"}
            ajuda="Soma do previsto dos itens de receita própria (Projetos, PCI, Água, Despachante, CND/CNO) dos processos não cancelados." />
          <Metric label="Valor já recebido" value={indicatorsQuery.data ? formatCurrency(indicatorsQuery.data.recebido / 100) : "—"}
            ajuda="Soma dos recebimentos confirmados dos itens de receita própria (Projetos, PCI, Água, Despachante, CND/CNO) dos processos não cancelados." />
          <Metric label="A receber" value={indicatorsQuery.data ? formatCurrency((indicatorsQuery.data.contratado - indicatorsQuery.data.recebido) / 100) : "—"}
            ajuda="Valor contratado menos valor já recebido." />
        </div>

        <div className="flex max-w-xs items-center gap-2">
          <Label>Status</Label>
          <Select value={filter} disabled={defaultMutation.isPending} onValueChange={value => { setFilter(value as Status | "all"); setPage(1); }}>
            <SelectTrigger className="bg-[#2C3E50]"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todos</SelectItem>{STATUSES.map(status => <SelectItem key={status} value={status}>{rotuloStatusProcesso(status)}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <Card className="border-[#C9A961]/20 bg-[#2C3E50] text-white">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle>Processos ({records.length})</CardTitle>
              <nav aria-label="Páginas de processos" className="flex items-center gap-2">
                <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-full border-[#C9A961]/60" aria-label="Página anterior" disabled={paginaAtual === 1 || listQuery.isFetching} onClick={() => setPage(paginaAtual - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                <span aria-live="polite" className="text-xs text-gray-300">{paginaAtual} de {totalPaginas}</span>
                <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-full border-[#C9A961]/60" aria-label="Próxima página" disabled={paginaAtual === totalPaginas || listQuery.isFetching} onClick={() => setPage(paginaAtual + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </nav>
            </CardHeader>
            <CardContent className="space-y-3">
              {listQuery.isLoading && <p className="text-gray-300">Carregando...</p>}
              {!listQuery.isLoading && !records.length && <p className="text-gray-300">Nenhum processo encontrado.</p>}
              {pageRecords.map(record => (
                // Pedido de 16/10: o botão Excluir fica dentro do quadro do próprio cliente,
                // separado por uma linha, para não parecer pertencer ao processo de baixo.
                <div key={record.id} className={`rounded-md border p-3 ${selectedId === record.id ? "border-[#C9A961]" : "border-white/10"}`}>
                  <button type="button" disabled={defaultMutation.isPending} onClick={() => setSelectedId(record.id)} className="w-full text-left disabled:opacity-60">
                    <div className="flex items-start justify-between gap-2"><strong>{record.clientName}</strong><Badge variant="secondary">{rotuloStatusProcesso(record.status)}</Badge></div>
                    {/* Pedido de 16/10: sem o aviso "Aguardando dados técnicos"; tipo e responsável só aparecem quando existem. */}
                    {record.type.trim() && record.responsible.trim() && <p className="mt-1 text-sm text-gray-300">{record.type} · {record.responsible}</p>}
                    {/* Pedido de 25/10 (noite): Total geral (previsto) do financeiro do processo. */}
                    <p className="text-sm text-[#C9A961]" title="Total geral (previsto) da tabela financeira do processo">{currency(record.totalPrevisto)}</p>
                  </button>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                    {record.leadId ? <Link href={`/admin/crm/${record.leadId}`} className="text-sm text-[#E6CA88] underline">Abrir cadastro CRM</Link> : <span />}
                    <AcoesExcluir rotulo={record.clientName}
                      onExcluir={async () => { await removeMutation.mutateAsync({ id: record.id }); if (selectedId === record.id) setSelectedId(undefined); await refresh(); }} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="border-[#C9A961]/20 bg-[#2C3E50] text-white">
            <CardHeader><CardTitle>{selected ? selected.clientName : "Detalhes"}</CardTitle></CardHeader>
            <CardContent>
              {!selected && <p className="text-gray-300">Selecione um processo para acompanhar o workflow.</p>}
              {selected && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    variant="outline"
                    className="gap-2 border-[#C9A961]/60 text-[#E6CA88]"
                    onClick={() => {
                      setForm({
                        clientName: selected.clientName,
                        clientPhone: selected.clientPhone ?? "",
                        type: selected.type,
                        address: selected.address,
                        registration: selected.registration ?? "",
                        registryOffice: selected.registryOffice ?? "",
                        responsible: selected.responsible,
                        serviceValue: String(Number(selected.serviceValue)),
                        expectedEndAt: selected.expectedEndAt ? new Date(selected.expectedEndAt).toISOString().slice(0, 10) : "",
                        description: selected.description,
                      });
                      setEditOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />Editar dados do processo
                  </Button>
                  <Button type="button" variant="outline" disabled={defaultMutation.isPending} className="gap-2 border-[#C9A961]/60 text-[#E6CA88]" onClick={() => defaultMutation.mutate({ regularizacaoId: selected.id })}>
                    <WandSparkles className="h-4 w-4" />{defaultMutation.isPending ? "Preenchendo..." : "Gerar valor padrão"}
                  </Button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div><p className="text-xs text-gray-300">Cliente</p><p>{selected.clientName}{selected.clientPhone ? ` · ${selected.clientPhone}` : ""}</p></div>
                    {/* EPIC-033 S-4 (C9): estes campos saíram da edição em 16/10 (decisão registrada); só aparecem quando têm valor
                        gravado, em vez de mostrar "—" sem ter onde preencher. */}
                    {(selected.type || selected.responsible) && <div><p className="text-xs text-gray-300">Tipo / responsável</p><p>{[selected.type, selected.responsible].filter(Boolean).join(" · ")}</p></div>}
                    {selected.address && <div><p className="text-xs text-gray-300">Imóvel</p><p>{selected.address}</p></div>}
                    {(selected.registration || selected.registryOffice) && <div><p className="text-xs text-gray-300">Matrícula / cartório</p><p>{[selected.registration, selected.registryOffice].filter(Boolean).join(" · ")}</p></div>}
                    <Field label="Status do processo">
                      <Select value={selected.status} onValueChange={status => updateMutation.mutate({ id: selected.id, status: status as Status })}>
                        <SelectTrigger className="bg-[#1A2332]"><SelectValue>{rotuloStatusProcesso(selected.status)}</SelectValue></SelectTrigger>
                        <SelectContent>{STATUSES.map(status => <SelectItem key={status} value={status}>{rotuloStatusProcesso(status)}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                  </div>

                  <EtapasProcesso regularizacaoId={selected.id} etapas={selected.etapas} progressoEtapas={selected.progressoEtapas} onMudou={() => void refresh()} />
                  <FinanceiroRegularizacaoTabela
                    regularizacaoId={selected.id}
                    financeiro={selected.financeiro}
                    recebimentos={selected.recebimentos}
                    itensComRecebimento={selected.itensComRecebimento}
                    onMudou={() => void refresh()}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <Dialog open={confirmDefaultTarget !== undefined} onOpenChange={open => { if (!open && !defaultMutation.isPending) setConfirmDefaultTarget(undefined); }}>
        <DialogContent className="bg-[#1A2332] text-white">
          <DialogHeader><DialogTitle>Substituir valores previstos?</DialogTitle></DialogHeader>
          <p><strong>{confirmDefaultTarget?.nome}</strong> já tem valores previstos diferentes. Aplicar a tabela padrão substituirá esses valores. Os recebimentos serão preservados e os valores continuarão editáveis.</p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" disabled={defaultMutation.isPending} onClick={() => setConfirmDefaultTarget(undefined)}>Cancelar</Button>
            <Button disabled={defaultMutation.isPending} onClick={() => { if (confirmDefaultTarget) defaultMutation.mutate({ regularizacaoId: confirmDefaultTarget.id, confirmarSubstituicao: true }); }}>Aplicar padrão</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-[#1A2332] text-white">
          <DialogHeader><DialogTitle>Dados do processo</DialogTitle></DialogHeader>
          {selected && (
            <>
              {/* Pedido de 16/10: só os dados que vêm do lead (cliente e telefone). Os demais
                  campos saíram da tela; os valores já gravados ficam preservados. */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={selected.leadId ? "Cliente (do CRM)" : "Cliente"}><Input disabled={Boolean(selected.leadId)} value={form.clientName} onChange={e => setForm({ ...form, clientName: e.target.value })} /></Field>
                <Field label={selected.leadId ? "Telefone (do CRM)" : "Telefone"}><Input disabled={Boolean(selected.leadId)} value={form.clientPhone} onChange={e => setForm({ ...form, clientPhone: e.target.value })} /></Field>
              </div>
              {selected.leadId ? (
                <p className="text-xs text-gray-400">Dados do cadastro do lead no CRM. Para alterar, edite o lead.</p>
              ) : (
                <Button className="w-full bg-[#C9A961] text-[#1A2332]" disabled={updateMutation.isPending || form.clientName.trim().length < 2} onClick={() => updateMutation.mutate({
                  id: selected.id,
                  clientName: form.clientName,
                  clientPhone: form.clientPhone || null,
                })}>Salvar dados do processo</Button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label>{label}</Label>{children}</div>;
}

function Metric({ label, value, ajuda }: { label: string; value: string; ajuda?: string }) {
  return <Card className="border-[#C9A961]/20 bg-[#2C3E50] text-white"><CardContent className="flex items-center gap-3 pt-6"><Building2 className="h-6 w-6 shrink-0 text-[#C9A961]" /><div><p className="text-xs text-gray-300">{label}</p><p className="text-xl font-bold">{value}</p>{ajuda && <p className="mt-1 text-xs text-gray-400">{ajuda}</p>}</div></CardContent></Card>;
}
