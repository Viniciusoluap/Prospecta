import { useEffect, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { formatCurrency } from "@/lib/format";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  ArrowLeft,
  Building2,
  Receipt,
  TrendingDown,
  BarChart3,
  Plus,
  Landmark,
  BookOpen,
  Pencil,
  Inbox,
} from "lucide-react";
import TaxAccountingPanel from "./TaxAccountingPanel";
import AdminRelatorios from "./AdminRelatorios";
import BancosPanel from "./BancosPanel";
import { CamposCategoriaLancamento, categoriaLancamentoCompleta } from "@/components/bpo/CamposCategoriaLancamento";
import { SugerirVinculosDialog, VinculoClienteLancamento } from "@/components/bpo/VinculoClienteLancamento";
import { BarraLote } from "@/components/bpo/LoteLancamentos";
import { AvisoConsultaCadastral } from "@/components/AvisoConsultaCadastral";
import { useAutoPreenchimentoCnpj } from "@/hooks/useAutoPreenchimentoCadastral";
import { ImportarContaAzul } from "@/components/bpo/ImportarContaAzul";
import { AClassificarPanel } from "@/components/bpo/AClassificar";
import { CampoCentroCusto, CentrosCustoDialog } from "@/components/bpo/CentrosCusto";
import { FiltrosBpo, PainelValores } from "@/components/bpo/FiltrosBpo";
import { FILTROS_VAZIOS, filtrarClientes, filtrarMovimentacoes, filtrosDoLote, resumoDosLancamentos, type FiltrosTela } from "@shared/financeiro/bpo-filtros";
import { filtrarLancamentosLote } from "@shared/financeiro/bpo-lote";
import { rotulo } from "@shared/rotulos";
import { MESES_DRE, TRANSFERENCIA_INTERNA, recebidoDoLancamento } from "@shared/financeiro/bpo-extrato";
import { situacaoDoLancamento } from "@shared/financeiro/bpo-asaas";
import { ROTULOS_CATEGORIA_OPERACIONAL, catalogoDaCategoria } from "@shared/financeiro/bpo-operacional";

const SITUACAO: Record<string, { texto: string; cor: string }> = {
  pago: { texto: "PAGO", cor: "text-green-500" },
  vencido: { texto: "VENCIDO", cor: "text-red-400" },
  aberto: { texto: "EM ABERTO", cor: "text-amber-300" },
};

function formatCurrencyBR(value: number | string | null | undefined) {
  if (!value) return formatCurrency(0);
  const num = typeof value === "string" ? parseFloat(value) : value;
  return formatCurrency(num);
}

type Aba =
  | "clientes"
  | "cobrancas"
  | "despesas"
  | "a_classificar"
  | "dre"
  | "bancos"
  | "contabilidade"
  | "relatorios";

const emptyClienteForm = {
  // Pedido de 25/10 (noite), item 10: lead do CRM (dados vêm dele) ou cadastro livre (fornecedor/terceiro).
  leadId: null as number | null,
  razaoSocial: "",
  cnpj: "",
  cpf: "",
  responsavel: "",
  email: "",
  telefone: "",
  honorarios: "",
  diaVencimento: "10",
  dataInicio: "",
  observacoes: "",
};

const emptyLancamentoForm = {
  clienteId: "",
  clienteNomeLivre: "",
  tipo: "cobranca" as "cobranca" | "despesa",
  descricao: "",
  valor: "",
  vencimento: "",
  competencia: "",
  categoriaOperacional: "",
  vinculoOperacionalId: "",
  tipoDespesaObra: "",
  etapaObra: "",
  // 12/11 (noite): centro de custo voltou (cadastro em "Centros de custo"; opcional).
  centroCustos: "",
};

export default function AdminBpo({ initialTab }: { initialTab?: Aba } = {}) {
  const requestedTab = new URLSearchParams(window.location.search).get(
    "aba"
  ) as Aba | null;
  const [aba, setAba] = useState<Aba>(
    requestedTab &&
      [
        "clientes",
        "cobrancas",
        "despesas",
        "a_classificar",
        "dre",
        "bancos",
        "contabilidade",
        "relatorios",
      ].includes(requestedTab)
      ? requestedTab
      : (initialTab ?? "clientes")
  );
  const [clienteOpen, setClienteOpen] = useState(false);
  const [lancamentoOpen, setLancamentoOpen] = useState(false);
  const [clienteForm, setClienteForm] = useState(emptyClienteForm);
  // EPIC-029 S-1: CNPJ completo e válido preenche a razão social se estiver vazia (cliente do CRM fica de fora: dados vêm do lead).
  const consultaCnpjCliente = useAutoPreenchimentoCnpj({
    valor: clienteForm.cnpj,
    desligado: Boolean(clienteForm.leadId),
    campos: { razaoSocial: clienteForm.razaoSocial },
    mapear: d => ({ razaoSocial: d.razaoSocial }),
    aplicar: patch => setClienteForm(f => ({ ...f, ...patch })),
  });
  const [lancamentoForm, setLancamentoForm] = useState(emptyLancamentoForm);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [clienteAberto, setClienteAberto] = useState<number | null>(null);
  const [dreVisao, setDreVisao] = useState<"competencia" | "categoria">("competencia");
  // Lote 3, item 16/17: seleção em lote e ação em massa de vínculos.
  const [selecionados, setSelecionados] = useState<number[]>([]);
  const [sugerirVinculosOpen, setSugerirVinculosOpen] = useState(false);
  useEffect(() => { setSelecionados([]); }, [aba]);

  const utils = trpc.useUtils();
  const { data: clientes = [] } = trpc.bpo.clientes.list.useQuery();
  const { data: lancamentos = [] } = trpc.bpo.lancamentos.list.useQuery();
  // Lote 3, item 15: filtros Mês/Ano do DRE (competência), aplicados no servidor às duas visões.
  const [dreMes, setDreMes] = useState("");
  const [dreAno, setDreAno] = useState("");
  const [dreCentro, setDreCentro] = useState("");
  const filtroDre = { mes: dreMes || null, ano: dreAno || null, centroCusto: dreCentro || null };
  // 12/11 (noite), bloco 4: filtros de Cobranças/Despesas/A classificar e de Clientes.
  const [filtros, setFiltros] = useState<FiltrosTela>(FILTROS_VAZIOS);
  const [clienteBusca, setClienteBusca] = useState("");
  const [clienteStatus, setClienteStatus] = useState("todos");
  const { data: centrosDre = [] } = trpc.bpo.centrosCusto.list.useQuery(undefined, { enabled: aba === "dre" });
  const { data: dreRows = [] } = trpc.bpo.dre.useQuery(filtroDre);
  const { data: dreCategorias = [] } = trpc.bpo.dreCategorias.useQuery(filtroDre);
  const { data: dreAnos = [] } = trpc.bpo.dreAnos.useQuery();
  const dreTotal = dreRows.reduce((t: { cobrancas: number; despesas: number }, r: any) => ({ cobrancas: t.cobrancas + Math.round(r.cobrancas * 100), despesas: t.despesas + Math.round(r.despesas * 100) }), { cobrancas: 0, despesas: 0 });
  const { data: catalogoOperacional } = trpc.bpo.lancamentos.catalogoOperacional.useQuery();
  // Pedido de 12/11 (noite): contador da aba "A classificar".
  const { data: contagemAClassificar } = trpc.bpo.aClassificar.contagem.useQuery();

  const createCliente = trpc.bpo.clientes.create.useMutation({
    onSuccess: r => {
      toast.success(`Cliente BPO cadastrado!${r.vinculadas ? ` ${r.vinculadas} movimentação(ões) do mesmo nome vinculada(s).` : ""}`);
      utils.bpo.clientes.list.invalidate();
      utils.bpo.lancamentos.list.invalidate();
      setClienteOpen(false);
      setClienteForm(emptyClienteForm);
    },
    onError: e => toast.error(e.message),
  });

  const mudarStatusCliente = trpc.bpo.clientes.updateStatus.useMutation({
    onSuccess: () => { toast.success("Situação do cliente atualizada."); utils.bpo.clientes.list.invalidate(); },
    onError: e => toast.error(e.message),
  });

  const importarClientes = trpc.bpo.clientes.importarCrm.useMutation({
    onSuccess: r => {
      toast.success(`CRM sincronizado: ${r.inseridos} novo(s), ${r.atualizados} atualizado(s), ${r.inalterados} sem alteração.`);
      utils.bpo.clientes.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const createLancamento = trpc.bpo.lancamentos.create.useMutation({
    onSuccess: () => {
      toast.success("Lançamento registrado!");
      utils.bpo.lancamentos.list.invalidate();
      utils.bpo.dre.invalidate();
      utils.bpo.dreCategorias.invalidate();
      utils.bpo.clientes.list.invalidate();
      setLancamentoOpen(false);
      setLancamentoForm(emptyLancamentoForm);
      setRequestKey(crypto.randomUUID());
    },
    onError: e => toast.error(e.message),
  });

  const marcarPago = trpc.bpo.lancamentos.marcarPago.useMutation({
    onSuccess: () => {
      toast.success("Marcado como pago!");
      utils.bpo.aClassificar.invalidate();
      utils.bpo.lancamentos.list.invalidate();
      utils.bpo.dre.invalidate();
      utils.bpo.clientes.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const [editando, setEditando] = useState<any | null>(null);
  const [recebendo, setRecebendo] = useState<{ id: number; requestKey: string; valor: number; saldo: number; recebidoEm: string; observacoes: string } | null>(null);
  const receber = trpc.bpo.lancamentos.receber.useMutation({
    onSuccess: () => { setRecebendo(null); toast.success("Recebimento registrado."); utils.bpo.aClassificar.invalidate(); utils.bpo.lancamentos.list.invalidate(); utils.bpo.dre.invalidate(); utils.bpo.dreCategorias.invalidate(); utils.bpo.clientes.list.invalidate(); },
    onError: e => toast.error(e.message),
  });
  const editarLancamento = trpc.bpo.lancamentos.editar.useMutation({
    onSuccess: () => {
      toast.success("Lançamento atualizado e registrado no histórico.");
      setEditando(null);
      utils.bpo.lancamentos.list.invalidate(); utils.bpo.dre.invalidate(); utils.bpo.dreCategorias.invalidate(); utils.bpo.clientes.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const filtroOperacional = new URLSearchParams(window.location.search);
  const filtrados = lancamentos.filter(l => (!filtroOperacional.get("categoriaOperacional") || l.categoriaOperacional === filtroOperacional.get("categoriaOperacional")) && (!filtroOperacional.get("vinculoOperacionalId") || l.vinculoOperacionalId === filtroOperacional.get("vinculoOperacionalId")));
  const clienteNome = (l: any) =>
    clientes.find((c: any) => c.id === l.clienteId)?.razaoSocial ??
    l.clienteNomeLivre ??
    "—";
  // Os mesmos filtros que o "Excluir tudo" aplica no servidor (filtrarLancamentosLote): o que está oculto nunca entra.
  const filtrosLote = filtrosDoLote(filtros);
  const aplicarFiltros = <T extends { clienteId: number | null; clienteNomeLivre?: string | null }>(xs: T[]) =>
    filtrarLancamentosLote(xs.map(l => ({ ...l, clienteNome: clienteNome(l) === "—" ? null : clienteNome(l) })) as any[], filtrosLote) as unknown as T[];
  const cobrancas = aplicarFiltros(filtrados.filter((l: any) => l.tipo !== "despesa"));
  const despesas = aplicarFiltros(filtrados.filter((l: any) => l.tipo === "despesa"));
  const visiveisAba = new Set((aba === "cobrancas" ? cobrancas : despesas).map((l: any) => l.id));
  const selecionadosVisiveis = selecionados.filter(id => visiveisAba.has(id));
  const anosLancamentos = Array.from(new Set(lancamentos.map(l => l.competencia.slice(0, 4)).filter(a => /^\d{4}$/.test(a))));
  const clientesFiltrados = filtrarClientes(clientes as any[], { busca: clienteBusca, status: clienteStatus }) as typeof clientes;

  const abaClass = (a: Aba) =>
    `px-4 py-2 rounded-lg text-sm font-bold transition-colors ${aba === a ? "bg-[#C9A961] text-[#1A2332]" : "bg-[#2C3E50] text-gray-300 hover:text-white"}`;

  return (
    <div className="min-h-screen bg-[#1A2332] text-white">
      <div className="bg-[#0F1923] border-b border-[#C9A961]/20 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Link href="/admin">
              <Button
                variant="ghost"
                size="icon"
                className="w-fit text-gray-400 hover:text-white"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-[#C9A961]">
                BPO Financeiro
              </h1>
              <p className="text-gray-400 text-sm">
                Terceirização contábil — clientes, cobranças e DRE
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="border-[#C9A961]/30 text-[#C9A961]" disabled={importarClientes.isPending} onClick={() => importarClientes.mutate()}>
              {importarClientes.isPending ? "Importando…" : "Importar clientes"}
            </Button>
            <ImportarContaAzul />
            <CentrosCustoDialog />
            <Dialog open={clienteOpen} onOpenChange={setClienteOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="outline"
                  className="border-[#C9A961]/30 text-[#C9A961]"
                >
                  <Plus className="h-4 w-4 mr-2" /> Cliente BPO
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-[#1A2332] border-[#C9A961]/20 text-white max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="text-[#C9A961]">
                    Novo Cliente BPO
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <p className="text-sm text-gray-300">Cadastro livre para clientes avulsos, fornecedores e terceiros. Para clientes do CRM, utilize Importar clientes.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <Label className="text-gray-300">Nome / Razão Social *</Label>
                      <Input
                        value={clienteForm.razaoSocial}
                        disabled={Boolean(clienteForm.leadId)}
                        onChange={e =>
                          setClienteForm(f => ({
                            ...f,
                            razaoSocial: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">CNPJ</Label>
                      <Input
                        value={clienteForm.cnpj}
                        onChange={e =>
                          setClienteForm(f => ({ ...f, cnpj: e.target.value }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                      <AvisoConsultaCadastral estado={consultaCnpjCliente} />
                    </div>
                    <div>
                      <Label className="text-gray-300">CPF</Label>
                      <Input
                        value={clienteForm.cpf}
                        disabled={Boolean(clienteForm.leadId)}
                        onChange={e =>
                          setClienteForm(f => ({ ...f, cpf: e.target.value }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Responsável</Label>
                      <Input
                        value={clienteForm.responsavel}
                        placeholder="igual ao nome, se vazio"
                        onChange={e =>
                          setClienteForm(f => ({
                            ...f,
                            responsavel: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Telefone</Label>
                      <Input
                        value={clienteForm.telefone}
                        disabled={Boolean(clienteForm.leadId)}
                        onChange={e =>
                          setClienteForm(f => ({
                            ...f,
                            telefone: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-gray-300">Email</Label>
                      <Input
                        value={clienteForm.email}
                        disabled={Boolean(clienteForm.leadId)}
                        onChange={e =>
                          setClienteForm(f => ({ ...f, email: e.target.value }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">
                        Honorário mensal (R$, opcional)
                      </Label>
                      <CurrencyInput
                        value={clienteForm.honorarios ? Number(clienteForm.honorarios) : 0}
                        onChange={v =>
                          setClienteForm(f => ({
                            ...f,
                            honorarios: v ? String(v) : "",
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Dia de Vencimento</Label>
                      <Input
                        type="number"
                        value={clienteForm.diaVencimento}
                        onChange={e =>
                          setClienteForm(f => ({
                            ...f,
                            diaVencimento: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-gray-300">Data de início (opcional)</Label>
                      <Input
                        type="date"
                        value={clienteForm.dataInicio}
                        onChange={e =>
                          setClienteForm(f => ({
                            ...f,
                            dataInicio: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-gray-300">Observações</Label>
                      <Textarea
                        value={clienteForm.observacoes}
                        onChange={e =>
                          setClienteForm(f => ({
                            ...f,
                            observacoes: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                        rows={2}
                      />
                    </div>
                  </div>
                  <Button
                    onClick={() =>
                      createCliente.mutate({
                        ...clienteForm,
                        leadId: clienteForm.leadId,
                        honorarios: clienteForm.honorarios ? parseFloat(clienteForm.honorarios) : null,
                        diaVencimento:
                          Math.min(31, Math.max(1, parseInt(clienteForm.diaVencimento) || 10)),
                        dataInicio: clienteForm.dataInicio || null,
                      })
                    }
                    disabled={
                      createCliente.isPending ||
                      clienteForm.razaoSocial.trim().length < 2
                    }
                    className="w-full bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold"
                  >
                    Cadastrar Cliente
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <Dialog open={lancamentoOpen} onOpenChange={setLancamentoOpen}>
              <DialogTrigger asChild>
                <Button className="bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold">
                  <Plus className="h-4 w-4 mr-2" /> Lançamento
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-[#1A2332] border-[#C9A961]/20 text-white max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="text-[#C9A961]">
                    Novo Lançamento
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-gray-300">Tipo</Label>
                      <Select
                        value={lancamentoForm.tipo}
                        onValueChange={(v: any) =>
                          setLancamentoForm(f => ({ ...f, tipo: v, categoriaOperacional: "", vinculoOperacionalId: "", tipoDespesaObra: "", etapaObra: "" }))
                        }
                      >
                        <SelectTrigger className="w-full bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cobranca">Cobrança</SelectItem>
                          <SelectItem value="despesa">Despesa</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <CamposCategoriaLancamento
                      tipo={lancamentoForm.tipo}
                      catalogo={catalogoOperacional as any}
                      valor={lancamentoForm}
                      onChange={v => setLancamentoForm(f => ({ ...f, ...v }))}
                      onVinculo={o => setLancamentoForm(f => ({ ...f, clienteNomeLivre: o?.clienteNome || f.clienteNomeLivre }))}
                    />
                    <div>
                      <Label className="text-gray-300">Cliente BPO</Label>
                      <Select
                        value={lancamentoForm.clienteId || "none"}
                        onValueChange={v =>
                          setLancamentoForm(f => ({
                            ...f,
                            clienteId: v === "none" ? "" : v,
                          }))
                        }
                      >
                        <SelectTrigger className="w-full bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">
                            Nenhum (nome livre)
                          </SelectItem>
                          {clientes.map((c: any) => (
                            <SelectItem key={c.id} value={String(c.id)}>
                              {c.razaoSocial}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {!lancamentoForm.clienteId && (
                      <div className="sm:col-span-2">
                        <Label className="text-gray-300">
                          Nome (cliente/lead sem cadastro BPO)
                        </Label>
                        <Input
                          value={lancamentoForm.clienteNomeLivre}
                          onChange={e =>
                            setLancamentoForm(f => ({
                              ...f,
                              clienteNomeLivre: e.target.value,
                            }))
                          }
                          className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                        />
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <Label className="text-gray-300">Descrição *</Label>
                      <Input
                        value={lancamentoForm.descricao}
                        onChange={e =>
                          setLancamentoForm(f => ({
                            ...f,
                            descricao: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Valor (R$) *</Label>
                      <CurrencyInput
                        value={lancamentoForm.valor ? Number(lancamentoForm.valor) : 0}
                        onChange={v =>
                          setLancamentoForm(f => ({
                            ...f,
                            valor: v ? String(v) : "",
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-gray-300">Vencimento *</Label>
                      <Input
                        type="date"
                        value={lancamentoForm.vencimento}
                        onChange={e =>
                          setLancamentoForm(f => ({
                            ...f,
                            vencimento: e.target.value,
                          }))
                        }
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                    <CampoCentroCusto valor={lancamentoForm.centroCustos} onChange={v => setLancamentoForm(f => ({ ...f, centroCustos: v ?? "" }))} />
                    <div>
                      <Label className="text-gray-300">Competência *</Label>
                      <Input
                        type="month"
                        value={lancamentoForm.competencia}
                        onChange={e =>
                          setLancamentoForm(f => ({
                            ...f,
                            competencia: e.target.value,
                          }))
                        }
                        placeholder="2026-09"
                        className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                      />
                    </div>
                  </div>
                  <Button
                    onClick={() =>
                      createLancamento.mutate({
                        requestKey,
                        ...lancamentoForm,
                        clienteId: lancamentoForm.clienteId
                          ? parseInt(lancamentoForm.clienteId)
                          : undefined,
                        clienteNomeLivre:
                          lancamentoForm.clienteNomeLivre || undefined,
                        valor: parseFloat(lancamentoForm.valor),
                        vinculoOperacionalId: lancamentoForm.vinculoOperacionalId || null,
                        centroCustos: lancamentoForm.centroCustos || null,
                      })
                    }
                    disabled={
                      createLancamento.isPending ||
                      !categoriaLancamentoCompleta(lancamentoForm.tipo, lancamentoForm) ||
                      !lancamentoForm.descricao ||
                      !lancamentoForm.valor ||
                      !lancamentoForm.vencimento ||
                      !lancamentoForm.competencia
                    }
                    className="w-full bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold"
                  >
                    Registrar
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        <div className="flex gap-2 flex-wrap">
          <button
            className={abaClass("clientes")}
            onClick={() => setAba("clientes")}
          >
            <Building2 className="h-4 w-4 inline mr-1" /> Clientes
          </button>
          <button
            className={abaClass("cobrancas")}
            onClick={() => setAba("cobrancas")}
          >
            <Receipt className="h-4 w-4 inline mr-1" /> Cobranças
          </button>
          <button
            className={abaClass("despesas")}
            onClick={() => setAba("despesas")}
          >
            <TrendingDown className="h-4 w-4 inline mr-1" /> Despesas
          </button>
          <button
            className={abaClass("a_classificar")}
            onClick={() => setAba("a_classificar")}
          >
            <Inbox className="h-4 w-4 inline mr-1" /> A classificar{contagemAClassificar?.total ? ` (${contagemAClassificar.total})` : ""}
          </button>
          <button className={abaClass("dre")} onClick={() => setAba("dre")}>
            <BarChart3 className="h-4 w-4 inline mr-1" /> DRE
          </button>
          <button
            className={abaClass("bancos")}
            onClick={() => setAba("bancos")}
          >
            <Landmark className="h-4 w-4 inline mr-1" /> Bancos
          </button>
          <button
            className={abaClass("contabilidade")}
            onClick={() => setAba("contabilidade")}
          >
            <BookOpen className="h-4 w-4 inline mr-1" /> Contabilidade
          </button>
          <button
            className={abaClass("relatorios")}
            onClick={() => setAba("relatorios")}
          >
            <BarChart3 className="h-4 w-4 inline mr-1" /> Relatórios
          </button>
        </div>

        {aba === "clientes" && (
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-gray-100">
            <CardHeader>
              <CardTitle className="text-[#C9A961]">
                Clientes BPO ({clientesFiltrados.length}{clientesFiltrados.length !== clientes.length ? ` de ${clientes.length}` : ""})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="col-span-full sm:col-span-2">
                  <Label className="text-gray-300">Busca</Label>
                  <Input aria-label="Buscar cliente" value={clienteBusca} onChange={e => setClienteBusca(e.target.value)} placeholder="nome, CPF ou CNPJ" className="mt-1 bg-[#1A2332] border-[#C9A961]/30 text-white" />
                </div>
                <div>
                  <Label className="text-gray-300">Situação</Label>
                  <select aria-label="Situação do cliente" value={clienteStatus} onChange={e => setClienteStatus(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-[#C9A961]/30 bg-[#1A2332] px-2 text-white">
                    <option value="todos">Todas</option><option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option>
                  </select>
                </div>
                {(clienteBusca || clienteStatus !== "todos") && <div className="col-span-full"><Button variant="ghost" size="sm" className="text-gray-300" onClick={() => { setClienteBusca(""); setClienteStatus("todos"); }}>Limpar filtros</Button></div>}
              </div>
              {clientes.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <Building2 className="h-12 w-12 mx-auto mb-3 opacity-20" />
                  <p>Nenhum cliente BPO cadastrado</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {/* Pedido de 25/10 (noite), item 10: total recebido e em aberto por cliente; clique expande os lançamentos. */}
                  {clientesFiltrados.length === 0 && <p className="text-sm text-gray-400">Nenhum cliente com esses filtros.</p>}
                  {clientesFiltrados.map(c => (
                    <div key={c.id} className="p-3 bg-[#1A2332] rounded-lg">
                      <button type="button" className="flex w-full items-center justify-between gap-3 flex-wrap text-left"
                        onClick={() => setClienteAberto(clienteAberto === c.id ? null : c.id)}>
                        <div>
                          <p className="text-white font-medium">
                            {c.razaoSocial}
                            {c.leadId ? <span className="ml-2 text-xs text-[#C9A961]">lead do CRM</span> : null}
                          </p>
                          <p className="text-xs text-gray-400">
                            {[c.telefone, `situação: ${rotulo(c.status)}`, Number(c.honorarios) > 0 ? `${formatCurrencyBR(c.honorarios)}/mês` : ""].filter(Boolean).join(" • ")}
                          </p>
                        </div>
                        <div className="text-right text-sm">
                          <p className="text-green-400 font-bold">Recebido {formatCurrencyBR(c.totalRecebido)}</p>
                          <p className="text-amber-300">Em aberto {formatCurrencyBR(c.totalEmAberto)}</p>
                        </div>
                      </button>
                      {clienteAberto === c.id && (
                        <div className="mt-2 border-t border-white/10 pt-2 space-y-1">
                          {/* EPIC-033 S-4 (C9): a situação do cliente muda aqui, ao abrir o cartão (o filtro "Situação" já existia). */}
                          <label className="flex items-center gap-2 pb-1 text-xs text-gray-300">
                            Situação do cliente
                            <select value={c.status} disabled={mudarStatusCliente.isPending}
                              onChange={e => mudarStatusCliente.mutate({ id: c.id, status: e.target.value as "ativo" | "pausado" | "encerrado" })}
                              className="h-8 rounded-md border border-[#C9A961]/30 bg-[#1A2332] px-2 text-white">
                              {(["ativo", "pausado", "encerrado"] as const).map(st => <option key={st} value={st}>{rotulo(st)}</option>)}
                            </select>
                          </label>
                          {lancamentos.filter(l => l.clienteId === c.id).length === 0
                            ? <p className="text-xs text-gray-400">Nenhum lançamento deste cliente.</p>
                            : lancamentos.filter(l => l.clienteId === c.id).map(l => (
                              <div key={l.id} className="flex justify-between gap-2 text-xs">
                                <span className="text-gray-200">{new Date(l.vencimento).toLocaleDateString("pt-BR", { timeZone: "UTC" })} • {l.descricao}</span>
                                <span className={`whitespace-nowrap font-bold ${l.tipo === "despesa" ? "text-red-400" : "text-green-400"}`}>
                                  {formatCurrencyBR(l.valor)} <span className={SITUACAO[situacaoDoLancamento(l)].cor}>{SITUACAO[situacaoDoLancamento(l)].texto}</span>
                                </span>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {(aba === "cobrancas" || aba === "despesas") && (
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-gray-100">
            <CardHeader>
              <CardTitle className="text-[#C9A961]">
                {aba === "cobrancas"
                  ? "Cobranças (entradas do extrato, cobranças do Asaas e lançamentos)"
                  : "Despesas"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <FiltrosBpo valor={filtros} onChange={f => { setFiltros(f); setSelecionados([]); }} anos={anosLancamentos} />
              <PainelValores resumo={resumoDosLancamentos(aba === "cobrancas" ? cobrancas : despesas)} despesa={aba === "despesas"} />
              <BarraLote
                aba={aba}
                visiveis={(aba === "cobrancas" ? cobrancas : despesas).map((l: any) => l.id)}
                selecionados={selecionadosVisiveis}
                setSelecionados={setSelecionados}
                filtros={{ ...filtrosLote, categoriaOperacional: filtroOperacional.get("categoriaOperacional"), vinculoOperacionalId: filtroOperacional.get("vinculoOperacionalId") }}
                onSugerirVinculos={() => setSugerirVinculosOpen(true)}
              />
              {(aba === "cobrancas" ? cobrancas : despesas).length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <Receipt className="h-12 w-12 mx-auto mb-3 opacity-20" />
                  <p>Nenhum lançamento encontrado</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {(aba === "cobrancas" ? cobrancas : despesas).map(
                    (l: any) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between p-3 bg-[#1A2332] rounded-lg gap-3 flex-wrap"
                      >
                        <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={`Selecionar ${l.descricao}`}
                          checked={selecionados.includes(l.id)}
                          onChange={e => setSelecionados(e.target.checked ? [...selecionados, l.id] : selecionados.filter(id => id !== l.id))} />
                        <div className="flex-1 min-w-[200px]">
                          <p className="text-white font-medium">
                            {l.descricao}
                          </p>
                          <p className="text-xs text-gray-400">
                            {clienteNome(l)}
                            {l.titular && l.titular !== clienteNome(l) ? ` • titular: ${l.titular}` : ""}
                            {" • "}{l.tipo === "receita" ? "Cobrança" : rotulo(l.tipo)}
                            {l.categoriaOperacional ? ` • ${(ROTULOS_CATEGORIA_OPERACIONAL as Record<string, string>)[l.categoriaOperacional] ?? l.categoriaOperacional}` : ""}
                            {` • ${l.categoria || "sem categoria"}`}
                            {l.centroCustos ? ` • centro de custo: ${l.centroCustos}` : ""}
                            {l.asaasPaymentId ? " • Asaas" : ""}
                            {l.bankTransactionId ? " • extrato bancário" : ""} • vence{" "}
                            {new Date(l.vencimento).toLocaleDateString("pt-BR")}{" "}
                            • comp. {l.competencia}
                            {l.pago && l.pagoEm
                              ? ` • pago em ${new Date(l.pagoEm).toLocaleDateString("pt-BR")}`
                              : ""}
                          </p>
                          {l.tipo !== "despesa" && <p className="text-xs text-gray-300">Recebido {formatCurrencyBR(recebidoDoLancamento(l))} · Saldo {formatCurrencyBR(Number(l.valor) - recebidoDoLancamento(l))}</p>}
                          {/* Bloco 2 (12/11): despesa com pagamento parcial pelo banco (dividir pagamentos). */}
                          {l.tipo === "despesa" && !l.pago && Number(l.valorRecebido) > 0 && <p className="text-xs text-gray-300">Pago {formatCurrencyBR(recebidoDoLancamento(l))} · Saldo {formatCurrencyBR(Number(l.valor) - recebidoDoLancamento(l))}</p>}
                          {l.categoriaOperacional && l.vinculoOperacionalId && (() => {
                            const opcoes = (catalogoOperacional?.[catalogoDaCategoria(l.tipo === "despesa" ? "despesa" : "cobranca", l.categoriaOperacional) as keyof typeof catalogoOperacional] ?? []) as any[];
                            const registro = opcoes.find(o => o.id === l.vinculoOperacionalId);
                            return registro ? <Link className="text-xs text-[#C9A961] underline" href={registro.href}>{registro.rotulo}</Link> : <p className="text-xs text-amber-300">Registro operacional indisponível</p>;
                          })()}
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <span
                            className={`font-bold text-lg ${l.tipo === "despesa" ? "text-red-400" : "text-green-400"}`}
                          >
                            {formatCurrencyBR(l.valor)}
                          </span>
                          <Button size="sm" variant="outline" className="h-7 text-xs border-[#C9A961]/30 text-[#C9A961]"
                            onClick={() => setEditando({ ...l, valor: String(l.valor), vencimento: new Date(l.vencimento).toISOString().slice(0, 10), motivo: "", observacoes: l.observacoes ?? "" })}>
                            <Pencil className="h-3 w-3 mr-1" /> Editar
                          </Button>
                          {!l.pago && l.tipo !== "despesa" && !l.asaasPaymentId && !l.bankTransactionId && <Button size="sm" onClick={() => setRecebendo({ id: l.id, requestKey: crypto.randomUUID(), valor: Number(l.valor) - recebidoDoLancamento(l), saldo: Number(l.valor) - recebidoDoLancamento(l), recebidoEm: new Date().toISOString().slice(0, 10), observacoes: "" })}>Registrar recebimento</Button>}
                          {!l.pago && (l.tipo === "despesa" || l.asaasPaymentId || l.bankTransactionId) && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs border-green-500/30 text-green-400 hover:bg-green-500/10"
                              onClick={() => marcarPago.mutate({ id: l.id })}
                              disabled={marcarPago.isPending}
                            >
                              Marcar pago
                            </Button>
                          )}
                          <span className={`text-xs font-bold ${SITUACAO[situacaoDoLancamento(l)].cor}`}>
                            {SITUACAO[situacaoDoLancamento(l)].texto}
                          </span>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {aba === "dre" && (
          <Card className="bg-[#2C3E50] border-[#C9A961]/20 text-gray-100">
            <CardHeader>
              <CardTitle className="text-[#C9A961] flex flex-wrap items-center justify-between gap-2">
                <span>DRE por {dreVisao === "competencia" ? "Competência" : "Categoria"}</span>
                <span className="flex gap-2">
                  {(["competencia", "categoria"] as const).map(v => (
                    <button key={v} type="button" onClick={() => setDreVisao(v)}
                      className={`px-3 py-1 rounded-full text-xs font-bold border ${dreVisao === v ? "bg-[#C9A961] text-[#1A2332] border-[#C9A961]" : "border-[#C9A961]/30 text-gray-300"}`}>
                      {v === "competencia" ? "Por competência" : "Por categoria"}
                    </button>
                  ))}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <div className="min-w-[160px] flex-1 sm:flex-none">
                  <Label className="text-gray-300">Mês</Label>
                  <select aria-label="Mês do DRE" value={dreMes} onChange={e => setDreMes(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-[#C9A961]/30 bg-[#1A2332] px-2 text-white">
                    <option value="">Todos os meses</option>
                    {MESES_DRE.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                  </select>
                </div>
                <div className="min-w-[120px] flex-1 sm:flex-none">
                  <Label className="text-gray-300">Ano</Label>
                  <select aria-label="Ano do DRE" value={dreAno} onChange={e => setDreAno(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-[#C9A961]/30 bg-[#1A2332] px-2 text-white">
                    <option value="">Todos os anos</option>
                    {Array.from(new Set([...dreAnos, ...(dreAno ? [dreAno] : [])])).map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div className="min-w-[180px] flex-1 sm:flex-none">
                  <Label className="text-gray-300">Centro de custo</Label>
                  <select aria-label="Centro de custo do DRE" value={dreCentro} onChange={e => setDreCentro(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-[#C9A961]/30 bg-[#1A2332] px-2 text-white">
                    <option value="">Todos</option>
                    {centrosDre.map(c => <option key={c.id} value={c.nome}>{c.nome}</option>)}
                  </select>
                </div>
                {(dreMes || dreAno || dreCentro) && <Button variant="ghost" size="sm" className="text-gray-300" onClick={() => { setDreMes(""); setDreAno(""); setDreCentro(""); }}>Limpar filtros</Button>}
                <p className="w-full text-xs text-gray-400">Filtra pela competência do lançamento; o centro de custo inclui os lançamentos com dois centros ("A / B").</p>
              </div>
              {dreVisao === "categoria" ? (
                dreCategorias.length === 0 ? (
                  <p className="text-center py-12 text-gray-400">Sem lançamentos para consolidar</p>
                ) : (
                  <div className="overflow-x-auto">
                    <p className="text-xs text-gray-400 mb-2">"{TRANSFERENCIA_INTERNA}" fica fora (não é receita nem despesa).</p>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-gray-300 text-xs uppercase">
                          <th className="py-2 pr-4">Categoria</th>
                          <th className="py-2 pr-4 text-right">Entradas</th>
                          <th className="py-2 pr-4 text-right">Saídas</th>
                          <th className="py-2 pr-4 text-right">Resultado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dreCategorias.map(r => (
                          <tr key={r.categoria} className="border-t border-[#C9A961]/10">
                            <td className="py-2 pr-4 text-white font-medium">{r.categoria}</td>
                            <td className="py-2 pr-4 text-right text-green-400 font-bold">{formatCurrencyBR(r.entradas)}</td>
                            <td className="py-2 pr-4 text-right text-red-400 font-bold">{formatCurrencyBR(r.saidas)}</td>
                            <td className={`py-2 pr-4 text-right font-black ${r.resultado >= 0 ? "text-green-300" : "text-red-300"}`}>{formatCurrencyBR(r.resultado)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : dreRows.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <BarChart3 className="h-12 w-12 mx-auto mb-3 opacity-20" />
                  <p>Sem lançamentos para consolidar</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-300 text-xs uppercase">
                        <th className="py-2 pr-4">Competência</th>
                        <th className="py-2 pr-4 text-right">Cobranças</th>
                        <th className="py-2 pr-4 text-right">Despesas</th>
                        <th className="py-2 pr-4 text-right">Resultado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dreRows.map((r: any) => (
                        <tr
                          key={r.competencia}
                          className="border-t border-[#C9A961]/10"
                        >
                          <td className="py-2 pr-4 text-white font-medium">
                            {r.competencia}
                          </td>
                          <td className="py-2 pr-4 text-right text-green-400 font-bold">
                            {formatCurrencyBR(r.cobrancas)}
                          </td>
                          <td className="py-2 pr-4 text-right text-red-400 font-bold">
                            {formatCurrencyBR(r.despesas)}
                          </td>
                          <td
                            className={`py-2 pr-4 text-right font-black ${r.resultado >= 0 ? "text-green-300" : "text-red-300"}`}
                          >
                            {formatCurrencyBR(r.resultado)}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-[#C9A961]/40">
                        <td className="py-2 pr-4 text-xs font-bold uppercase text-gray-300">Total</td>
                        <td className="py-2 pr-4 text-right text-green-400 font-black">{formatCurrencyBR(dreTotal.cobrancas / 100)}</td>
                        <td className="py-2 pr-4 text-right text-red-400 font-black">{formatCurrencyBR(dreTotal.despesas / 100)}</td>
                        <td className={`py-2 pr-4 text-right font-black ${dreTotal.cobrancas - dreTotal.despesas >= 0 ? "text-green-300" : "text-red-300"}`}>{formatCurrencyBR((dreTotal.cobrancas - dreTotal.despesas) / 100)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {aba === "a_classificar" && (
          <>
          <FiltrosBpo valor={filtros} onChange={setFiltros} anos={anosLancamentos} />
          <AClassificarPanel
            clientes={clientes}
            filtrar={{
              movimentacoes: ms => filtrarMovimentacoes(ms, filtrosLote),
              lancamentos: ls => filtrarLancamentosLote(ls, filtrosLote),
            }}
            onReceber={l => setRecebendo({ id: l.id, requestKey: crypto.randomUUID(), valor: Number(l.valor) - Number(l.valorRecebido), saldo: Number(l.valor) - Number(l.valorRecebido), recebidoEm: new Date().toISOString().slice(0, 10), observacoes: "" })}
            onMarcarPago={id => marcarPago.mutate({ id })}
          />
          </>
        )}

        {aba === "bancos" && <BancosPanel />}

        {aba === "contabilidade" && <TaxAccountingPanel />}
        {aba === "relatorios" && <AdminRelatorios embedded />}
      </div>

      <SugerirVinculosDialog open={sugerirVinculosOpen} onOpenChange={setSugerirVinculosOpen} />
      <Dialog open={Boolean(recebendo)} onOpenChange={o => !o && setRecebendo(null)}>
        <DialogContent className="bg-[#1A2332] text-white"><DialogHeader><DialogTitle>Registrar recebimento</DialogTitle></DialogHeader>
          {recebendo && <div className="space-y-3"><p>Saldo {formatCurrencyBR(recebendo.saldo)}</p><Label>Valor recebido</Label><CurrencyInput value={recebendo.valor} onChange={v => setRecebendo({ ...recebendo, valor: v })}/><Label>Data</Label><Input type="date" value={recebendo.recebidoEm} onChange={e => setRecebendo({ ...recebendo, recebidoEm: e.target.value })}/><Label>Observações</Label><Textarea value={recebendo.observacoes} onChange={e => setRecebendo({ ...recebendo, observacoes: e.target.value })}/><Button disabled={receber.isPending || recebendo.valor <= 0 || recebendo.valor > recebendo.saldo} onClick={() => receber.mutate(recebendo)}>Confirmar recebimento</Button></div>}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(editando)} onOpenChange={o => !o && setEditando(null)}>
        <DialogContent className="bg-[#1A2332] border-[#C9A961]/20 text-white max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="text-[#C9A961]">Editar lançamento</DialogTitle></DialogHeader>
          {editando && <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2"><Label>Descrição</Label><Input value={editando.descricao} onChange={e => setEditando({ ...editando, descricao: e.target.value })} className="bg-[#2C3E50] border-[#C9A961]/30" /></div>
            <div><Label>Valor (R$)</Label><CurrencyInput value={editando.valor ? Number(editando.valor) : 0} onChange={v => setEditando({ ...editando, valor: v ? String(v) : "" })} className="bg-[#2C3E50] border-[#C9A961]/30" /></div>
            <div><Label>Vencimento</Label><Input type="date" value={editando.vencimento} onChange={e => setEditando({ ...editando, vencimento: e.target.value })} className="bg-[#2C3E50] border-[#C9A961]/30" /></div>
            <div><Label>Competência</Label><Input type="month" value={editando.competencia} onChange={e => setEditando({ ...editando, competencia: e.target.value })} className="bg-[#2C3E50] border-[#C9A961]/30" /></div>
            <CampoCentroCusto valor={editando.centroCustos} onChange={v => setEditando({ ...editando, centroCustos: v })} />
            <div><Label>Cliente BPO</Label><select className="w-full bg-[#2C3E50] p-2" value={editando.clienteId ?? ""} onChange={e => setEditando({ ...editando, clienteId: e.target.value ? Number(e.target.value) : null })}><option value="">Cadastro livre</option>{clientes.map(c => <option key={c.id} value={c.id}>{c.razaoSocial}</option>)}</select></div>
            {!editando.clienteId && <div><Label>Nome / identificação</Label><Input value={editando.clienteNomeLivre ?? ""} onChange={e => setEditando({ ...editando, clienteNomeLivre: e.target.value })} className="bg-[#2C3E50] border-[#C9A961]/30" /></div>}
            {!editando.clienteId && <VinculoClienteLancamento lancamento={editando} clientes={clientes}
              onVinculado={r => setEditando({ ...editando, clienteId: r.clienteId, clienteNomeLivre: null, version: r.version })} />}
            <div className="sm:col-span-2"><Label>Observações</Label><Textarea value={editando.observacoes ?? ""} onChange={e => setEditando({ ...editando, observacoes: e.target.value })} className="bg-[#2C3E50] border-[#C9A961]/30" /></div>
            <CamposCategoriaLancamento
              tipo={editando.tipo === "despesa" ? "despesa" : "cobranca"}
              catalogo={catalogoOperacional as any}
              opcional
              valor={{ categoriaOperacional: editando.categoriaOperacional ?? "", vinculoOperacionalId: editando.vinculoOperacionalId ?? "", tipoDespesaObra: editando.tipoDespesaObra ?? "", etapaObra: editando.etapaObra ?? "" }}
              onChange={v => setEditando({ ...editando, ...v })}
            />
            <div className="sm:col-span-2"><Label>Motivo da alteração *</Label><Textarea value={editando.motivo} onChange={e => setEditando({ ...editando, motivo: e.target.value })} placeholder="Obrigatório para a trilha de auditoria" className="bg-[#2C3E50] border-[#C9A961]/30" /></div>
            {(editando.asaasPaymentId || editando.bankTransactionId) && <p className="sm:col-span-2 text-xs text-amber-300">Este é um ajuste interno. A origem externa e a conciliação serão preservadas.</p>}
            <Button className="sm:col-span-2 bg-[#C9A961] text-[#1A2332]" disabled={editarLancamento.isPending || editando.motivo.trim().length < 3 || !categoriaLancamentoCompleta(editando.tipo === "despesa" ? "despesa" : "cobranca", { categoriaOperacional: editando.categoriaOperacional ?? "", vinculoOperacionalId: editando.vinculoOperacionalId ?? "", tipoDespesaObra: editando.tipoDespesaObra ?? "", etapaObra: editando.etapaObra ?? "" }, true)}
              onClick={() => editarLancamento.mutate({
                id: editando.id, version: editando.version, motivo: editando.motivo, descricao: editando.descricao,
                valor: Number(editando.valor), clienteId: editando.clienteId,
                clienteNomeLivre: editando.clienteNomeLivre, vencimento: editando.vencimento, competencia: editando.competencia,
                observacoes: editando.observacoes,
                centroCustos: editando.centroCustos ?? null,
                categoriaOperacional: editando.categoriaOperacional, vinculoOperacionalId: editando.vinculoOperacionalId,
                tipoDespesaObra: editando.tipoDespesaObra, etapaObra: editando.etapaObra,
              })}>{editarLancamento.isPending ? "Salvando..." : "Salvar com auditoria"}</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
