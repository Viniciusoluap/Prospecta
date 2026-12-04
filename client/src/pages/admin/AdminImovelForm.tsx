import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { CampoLocalizacao } from "@/components/CampoLocalizacao";
import { mutarComProgresso } from "@/lib/envio-progresso";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { formatarNumeroParaEdicao, aplicarDigitacao } from "@/lib/numero-input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowLeft, ImagePlus, X } from "lucide-react";

const TIPOS = [
  "casa",
  "apartamento",
  "lote",
  "terreno",
  "comercial",
  "sala_comercial",
  "galpao",
  "chacara",
];
const TIPO_LABELS: Record<string, string> = {
  casa: "Casa",
  apartamento: "Apartamento",
  lote: "Lote",
  terreno: "Terreno",
  comercial: "Comercial",
  sala_comercial: "Sala comercial",
  galpao: "Galpão",
  chacara: "Chácara",
};
const STATUS_OPTIONS = [
  { value: "disponivel", label: "Disponível" },
  { value: "reservado", label: "Reservado" },
  { value: "vendido", label: "Vendido" },
  { value: "alugado", label: "Alugado" },
];
const MAX_FOTOS = 40;

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const MAX_DIM = 1200;
      let { width, height } = img;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width >= height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      try {
        const contexto = canvas.getContext("2d");
        if (!contexto) throw new Error("Não foi possível preparar a foto neste aparelho.");
        contexto.drawImage(img, 0, 0, width, height);
        let qualidade = 0.82;
        let resultado = canvas.toDataURL("image/jpeg", qualidade);
        while (resultado.length > 3_000_000 && qualidade > 0.44) {
          qualidade -= 0.12;
          resultado = canvas.toDataURL("image/jpeg", qualidade);
        }
        if (resultado.length > 3_000_000) throw new Error("Foto grande demais após otimização.");
        resolve(resultado);
      } catch (erro) {
        reject(erro);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`O formato de ${file.name} não é compatível com este navegador. Exporte como JPG.`));
    };
    img.src = url;
  });
}

interface FormState {
  titulo: string;
  slug: string;
  tipo: string;
  status: string;
  preco: string;
  areaM2: string;
  quartos: string;
  banheiros: string;
  vagas: string;
  endereco: string;
  bairro: string;
  cidade: string;
  estado: string;
  descricao: string;
  destaque: boolean;
  publicadoSite: boolean;
  reviewStatus: "pending" | "approved" | "rejected";
}

const EMPTY_FORM: FormState = {
  titulo: "",
  slug: "",
  tipo: "",
  status: "disponivel",
  preco: "",
  areaM2: "",
  quartos: "",
  banheiros: "",
  vagas: "",
  endereco: "",
  bairro: "",
  cidade: "",
  estado: "",
  descricao: "",
  destaque: false,
  publicadoSite: true,
  reviewStatus: "approved",
};

export default function AdminImovelForm() {
  const { id } = useParams<{ id?: string }>();
  const isEdit = !!id;
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const { data: imovel, isLoading } = trpc.imoveis.getById.useQuery(
    { id: Number(id) },
    { enabled: isEdit }
  );

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  // Buffer de texto de "Área (m²)" — mesmo motivo do `EstudoMassa.tsx`
  // (Lote 5): sem ele, o <Input> ficaria vinculado diretamente ao número
  // já parseado e cada tecla apagaria a vírgula decimal digitada. O
  // "Preço (R$)" usa `CurrencyInput`, que já cuida do próprio buffer.
  const [areaM2Texto, setAreaM2Texto] = useState("");
  const [slugTocado, setSlugTocado] = useState(false);
  const [fotos, setFotos] = useState<string[]>([]);
  const [localizacaoResolvendo, setLocalizacaoResolvendo] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const hydrated = useRef(false);
  const createdId = useRef<number | null>(null);
  const uploadKeys = useRef(new Map<string, string>());
  const [uploadStatus, setUploadStatus] = useState("");

  useEffect(() => {
    if (isEdit && imovel && !hydrated.current) {
      hydrated.current = true;
      setForm({
        titulo: imovel.titulo ?? "",
        slug: imovel.slug ?? "",
        tipo: imovel.tipo ?? "",
        status: imovel.status ?? "disponivel",
        preco: imovel.preco ?? "",
        areaM2: imovel.areaM2 ?? "",
        quartos: imovel.quartos?.toString() ?? "",
        banheiros: imovel.banheiros?.toString() ?? "",
        vagas: imovel.vagas?.toString() ?? "",
        endereco: imovel.endereco ?? "",
        bairro: imovel.bairro ?? "",
        cidade: imovel.cidade ?? "",
        estado: imovel.estado ?? "",
        descricao: imovel.descricao ?? "",
        destaque: !!imovel.destaque,
        publicadoSite: !!imovel.publicadoSite,
        reviewStatus: (["pending", "approved", "rejected"] as const).includes(
          imovel.reviewStatus as FormState["reviewStatus"]
        )
          ? (imovel.reviewStatus as FormState["reviewStatus"])
          : "pending",
      });
      setSlugTocado(true);
      setAreaM2Texto(imovel.areaM2 ? formatarNumeroParaEdicao(Number(imovel.areaM2)) : "");
      if (imovel.fotos) {
        try {
          setFotos(JSON.parse(imovel.fotos));
        } catch {
          setFotos([]);
        }
      }
      if (imovel.latitude && imovel.longitude) {
        setCoords({
          lat: parseFloat(imovel.latitude),
          lng: parseFloat(imovel.longitude),
        });
      }
    }
  }, [isEdit, imovel]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm(f => ({ ...f, [key]: value }));

  const handleTituloChange = (value: string) => {
    set("titulo", value);
    if (!slugTocado) set("slug", slugify(value));
  };

  const handlePrecoChange = (valor: number) => {
    set("preco", valor ? String(valor) : "");
  };

  const handleAreaM2Change = (valorTexto: string) => {
    const { texto, numero } = aplicarDigitacao(valorTexto);
    setAreaM2Texto(texto);
    set("areaM2", numero ? String(numero) : "");
  };
  const handleAreaM2Blur = () => {
    setAreaM2Texto(form.areaM2 ? formatarNumeroParaEdicao(Number(form.areaM2)) : "");
  };

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      const imgs = Array.from(files).filter(f => f.type.startsWith("image/"));
      const resultados = await Promise.allSettled(imgs.slice(0, MAX_FOTOS - fotos.length).map(compressImage));
      const compressed = resultados.flatMap(r => r.status === "fulfilled" ? [r.value] : []);
      const falhas = resultados.length - compressed.length;
      if (falhas) toast.error(`${falhas} foto(s) não puderam ser preparadas. Confira o formato no aparelho.`);
      setFotos(prev => [...prev, ...compressed].slice(0, MAX_FOTOS));
    },
    [fotos.length]
  );

  const removeFoto = (i: number) => setFotos(p => p.filter((_, j) => j !== i));
  const moveFoto = (i: number, j: number) =>
    setFotos(p => {
      const a = [...p];
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });

  // Item 4 (18/10): envio com progresso real, foto a foto.
  const [isPending, setIsPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (localizacaoResolvendo) {
      toast.error("Aguarde: a localização ainda está sendo lida do link do mapa.");
      return;
    }
    if (!form.titulo || !form.tipo || !form.cidade || !form.preco) {
      toast.error(
        "Preencha os campos obrigatórios: título, tipo, cidade e preço."
      );
      return;
    }
    // EPIC-033 S-4 (C6): na edição, campo apagado vai como null (o servidor grava vazio); na criação, simplesmente não vai.
    const vazio = isEdit || createdId.current ? null : undefined;
    const payload = {
      titulo: form.titulo,
      descricao: form.descricao || vazio,
      tipo: form.tipo,
      status: form.status as "disponivel" | "reservado" | "vendido" | "alugado",
      preco: Number(form.preco),
      quartos: form.quartos ? Number(form.quartos) : vazio,
      banheiros: form.banheiros ? Number(form.banheiros) : vazio,
      vagas: form.vagas ? Number(form.vagas) : vazio,
      areaM2: form.areaM2 ? Number(form.areaM2) : vazio,
      endereco: form.endereco || vazio,
      bairro: form.bairro || vazio,
      cidade: form.cidade,
      estado: form.estado || vazio,
      latitude: coords?.lat,
      longitude: coords?.lng,
      fotos: JSON.stringify(fotos.filter(f => !f.startsWith("data:"))),
      destaque: form.destaque,
      publicadoSite: form.publicadoSite,
      reviewStatus: form.reviewStatus,
    };
    setIsPending(true);
    try {
      const imovelId = isEdit ? Number(id) : createdId.current;
      let salvoId = imovelId;
      if (salvoId) {
        await mutarComProgresso("imoveis.update", { id: salvoId, ...payload });
      } else {
        const criado = await mutarComProgresso<{ id: number }>("imoveis.create", { slug: form.slug || slugify(form.titulo), ...payload });
        salvoId = criado.id;
        createdId.current = salvoId;
      }
      const novos = fotos.filter(f => f.startsWith("data:"));
      let ordem = [...fotos];
      for (let i = 0; i < novos.length; i++) {
        const foto = novos[i];
        const chave = uploadKeys.current.get(foto) ?? crypto.randomUUID();
        uploadKeys.current.set(foto, chave);
        setUploadStatus(`Enviando foto ${i + 1} de ${novos.length}`);
        const resultado = await mutarComProgresso<{ url: string }>("imoveis.adicionarFoto", { id: salvoId, foto, uploadKey: chave },
          { item: "foto", atual: i + 1, total: novos.length });
        ordem = ordem.map(f => f === foto ? resultado.url : f);
        setFotos(ordem);
      }
      if (novos.length) await mutarComProgresso("imoveis.update", { id: salvoId, fotos: JSON.stringify(ordem) });
      setUploadStatus("");
      toast.success(isEdit ? "Imóvel atualizado!" : "Imóvel cadastrado!");
      await utils.imoveis.list.invalidate();
      navigate("/admin/imoveis");
    } catch (erro) {
      setUploadStatus("Envio interrompido. Salve novamente para tentar as fotos restantes.");
      toast.error(erro instanceof Error ? erro.message : "Falha ao salvar o imóvel");
    } finally {
      setIsPending(false);
    }
  };

  if (isEdit && isLoading) {
    return (
      <div className="min-h-screen bg-[#1A2332] text-white flex items-center justify-center">
        <p className="text-gray-400">Carregando...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#1A2332] text-white">
      <div className="bg-[#0F1923] border-b border-[#C9A961]/20 px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center gap-4">
          <Link href="/admin/imoveis">
            <Button
              variant="ghost"
              size="icon"
              className="text-gray-400 hover:text-white"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <h1 className="text-2xl font-bold text-[#C9A961]">
            {isEdit ? "Editar Imóvel" : "Novo Imóvel"}
          </h1>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="space-y-3">
            <p className="text-xs font-bold text-[#C9A961]/80 uppercase tracking-widest">
              Dados Básicos
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Label className="text-gray-300">Título do Anúncio *</Label>
                <Input
                  value={form.titulo}
                  onChange={e => handleTituloChange(e.target.value)}
                  required
                  placeholder="Ex.: Casa 3 Quartos — Centro"
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-gray-300">Slug (URL)</Label>
                <Input
                  value={form.slug}
                  onChange={e => {
                    setSlugTocado(true);
                    set("slug", slugify(e.target.value));
                  }}
                  placeholder="casa-3-quartos-centro"
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
              <div>
                <Label className="text-gray-300">Tipo *</Label>
                <Select value={form.tipo} onValueChange={v => set("tipo", v)}>
                  <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS.map(t => (
                      <SelectItem key={t} value={t}>
                        {TIPO_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-gray-300">Situação *</Label>
                <Select
                  value={form.status}
                  onValueChange={v => set("status", v)}
                >
                  <SelectTrigger className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map(s => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-gray-300">Bairro</Label>
                <Input
                  value={form.bairro}
                  onChange={e => set("bairro", e.target.value)}
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
              <div>
                <Label className="text-gray-300">Cidade *</Label>
                <Input
                  value={form.cidade}
                  onChange={e => set("cidade", e.target.value)}
                  required
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
              <div>
                <Label className="text-gray-300">Estado (UF)</Label>
                <Input
                  value={form.estado}
                  onChange={e =>
                    set("estado", e.target.value.toUpperCase().slice(0, 2))
                  }
                  placeholder="MA"
                  maxLength={2}
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-gray-300">Endereço</Label>
                <Input
                  value={form.endereco}
                  onChange={e => set("endereco", e.target.value)}
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <p className="text-xs font-bold text-[#C9A961]/80 uppercase tracking-widest">
              Valores
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-300">Preço (R$) *</Label>
                <CurrencyInput
                  value={form.preco ? Number(form.preco) : 0}
                  onChange={handlePrecoChange}
                  required
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
              <div>
                <Label className="text-gray-300">Área (m²)</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={areaM2Texto}
                  onChange={e => handleAreaM2Change(e.target.value)}
                  onBlur={handleAreaM2Blur}
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <p className="text-xs font-bold text-[#C9A961]/80 uppercase tracking-widest">
              Características
            </p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <Label className="text-gray-300">Quartos</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.quartos}
                  onChange={e => set("quartos", e.target.value)}
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1 text-center"
                />
              </div>
              <div>
                <Label className="text-gray-300">Banheiros</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.banheiros}
                  onChange={e => set("banheiros", e.target.value)}
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1 text-center"
                />
              </div>
              <div>
                <Label className="text-gray-300">Vagas</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.vagas}
                  onChange={e => set("vagas", e.target.value)}
                  className="bg-[#2C3E50] border-[#C9A961]/30 text-white mt-1 text-center"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <p className="text-xs font-bold text-[#C9A961]/80 uppercase tracking-widest">
              Fotos
            </p>
            <div
              onClick={() =>
                fotos.length < MAX_FOTOS && inputRef.current?.click()
              }
              onDragOver={e => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => {
                e.preventDefault();
                setDrag(false);
                addFiles(e.dataTransfer.files);
              }}
              className={`border-2 border-dashed rounded-lg flex flex-col items-center justify-center gap-2 py-8 transition-colors ${
                fotos.length >= MAX_FOTOS
                  ? "opacity-50 cursor-not-allowed"
                  : "cursor-pointer"
              } ${drag ? "border-[#C9A961] bg-[#C9A961]/10" : "border-[#C9A961]/30 bg-[#2C3E50]/40 hover:border-[#C9A961]/60"}`}
            >
              <ImagePlus className="h-7 w-7 text-gray-400" />
              <p className="text-sm text-gray-300 font-medium">
                Clique ou arraste as fotos aqui
              </p>
              <p className="text-xs text-gray-400">
                {fotos.length}/{MAX_FOTOS} fotos
              </p>
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={e => e.target.files && addFiles(e.target.files)}
              />
            </div>
            {fotos.length > 0 && (
              <p role="status" className="text-sm text-[#C9A961]">{uploadStatus}</p>
            )}
            {fotos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {fotos.map((src, i) => (
                  <div
                    key={i}
                    className="relative aspect-square bg-[#2C3E50] rounded overflow-hidden"
                  >
                    <img
                      src={src}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                    {i === 0 && (
                      <span className="absolute top-1 left-1 bg-[#C9A961] text-[#1A2332] text-[9px] font-black px-1.5 py-0.5 uppercase leading-none rounded">
                        Capa
                      </span>
                    )}
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/60 py-1">
                      {i > 0 && (
                        <button
                          type="button"
                          onClick={() => moveFoto(i, i - 1)}
                          title="Tornar capa / mover para a esquerda"
                          className="bg-white text-black rounded-full w-6 h-6 text-xs font-bold flex items-center justify-center hover:bg-gray-100"
                        >
                          ←
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeFoto(i)}
                        title="Excluir foto"
                        className="bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-red-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      {i < fotos.length - 1 && (
                        <button
                          type="button"
                          onClick={() => moveFoto(i, i + 1)}
                          title="Mover para a direita"
                          className="bg-white text-black rounded-full w-6 h-6 text-xs font-bold flex items-center justify-center hover:bg-gray-100"
                        >
                          →
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <p className="text-xs font-bold text-[#C9A961]/80 uppercase tracking-widest">
              Localização Exata
            </p>
            <CampoLocalizacao coords={coords} onChange={setCoords} onResolvendo={setLocalizacaoResolvendo} />
          </section>

          <section className="space-y-3">
            <p className="text-xs font-bold text-[#C9A961]/80 uppercase tracking-widest">
              Publicação
            </p>
            {isEdit && imovel?.createdByUserId && (
              <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
                Imóvel enviado por corretor. Revise os dados e defina a situação
                antes de publicar.
              </div>
            )}
            <div className="max-w-xs">
              <Label className="text-gray-300">Situação da revisão</Label>
              {/* Item 7 (18/10): seletor nativo — o anterior aparecia vazio. */}
              <select
                aria-label="Situação da revisão"
                value={form.reviewStatus}
                onChange={e => set("reviewStatus", e.target.value as FormState["reviewStatus"])}
                className="mt-1 h-9 w-full rounded-md border border-[#C9A961]/30 bg-[#2C3E50] px-3 text-sm text-white"
              >
                <option value="pending">Pendente</option>
                <option value="approved">Aprovado</option>
                <option value="rejected">Recusado</option>
              </select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(
                [
                  ["destaque", "Destaque na home"],
                  ["publicadoSite", "Publicado no site"],
                ] as [keyof FormState, string][]
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 cursor-pointer text-sm text-gray-300"
                >
                  <Checkbox
                    checked={form[key] as boolean}
                    onCheckedChange={v => set(key, !!v as any)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <Label className="text-gray-300">Descrição</Label>
            <Textarea
              value={form.descricao}
              onChange={e => set("descricao", e.target.value)}
              rows={4}
              placeholder="Descreva o imóvel, características, diferenciais..."
              className="bg-[#2C3E50] border-[#C9A961]/30 text-white"
            />
          </section>

          <div className="flex gap-3 pt-2 border-t border-[#C9A961]/10">
            <Button
              type="submit"
              disabled={isPending}
              className="bg-[#C9A961] hover:bg-[#B8985A] text-[#1A2332] font-bold"
            >
              {isPending
                ? "Salvando..."
                : isEdit
                  ? "Salvar Alterações"
                  : "Cadastrar Imóvel"}
            </Button>
            <Link href="/admin/imoveis">
              <Button
                type="button"
                variant="outline"
                className="border-[#C9A961]/30 text-gray-300 hover:bg-[#C9A961]/10"
              >
                Cancelar
              </Button>
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
