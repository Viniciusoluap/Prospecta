// EPIC-031 S-2 — renomeia no Google Drive os arquivos ANTIGOS dos Projetos para o nome padrão curto.
// Autorização do dono (26/11/2026): "Pode renomear os arquivos do Google Drive sim" — só o NOME; nunca conteúdo,
// pasta, permissão nem exclusão.
//
// O nome desejado é EXATAMENTE o que a tela mostra hoje (mesmas funções puras de shared/projeto-documentos.ts, mesma
// lista, mesma ordem, mesmos argumentos):
//   - itens do checklist e documentos antigos: `nomesPadraoArquivosProjeto(files, { clientName, checklist })` sobre
//     operational_projects.files, como em AdminProjetos.tsx;
//   - entregas de revisão: o cálculo de ProjetoRevisoes.tsx (`Rev<ordem da revisão no projeto>`).
// Arquivo já GRAVADO no padrão (tem nome original guardado e nome no padrão) é mostrado como está e nunca é tocado.
// Só é renomeado o arquivo ANTIGO que tem registro em project_documents (ativo ou substituído, com o mesmo drive_file_id
// da tela). Depois de renomear, o nome fica GRAVADO (congelado) nos três lugares, para a tela continuar mostrando o mesmo
// nome para sempre (mesmo que outro arquivo do projeto seja apagado depois):
//   - operational_projects.files (ou project_revision_requests.deliveries): `name`/`nome` = nome novo e
//     `originalName`/`nomeOriginal` = o original (o que já estava, ou project_documents.original_name);
//   - project_documents.canonical_name = nome novo, drive_renamed_at = agora.
// project_documents.original_name NUNCA é alterado. Para desfazer, o registro guarda também (uma vez só, nunca
// sobrescrito), numa transação CONFIRMADA ANTES de qualquer escrita no Drive: drive_name_before (o nome que o arquivo
// tinha NO DRIVE, lido no GET; origem 'drive') — ou, se o arquivo já estava com o nome novo e nada foi lido antes, o
// canonical_name anterior (origem 'registro', ESTIMADO) —, canonical_name_before, list_name_before (o `name`/`nome` da
// lista) e list_original_added (se a rotina acrescentou `originalName`/`nomeOriginal`). Assim, se o banco falhar depois
// do PATCH ou o tempo esgotar com o Google já tendo aplicado o nome, o nome real antigo continua guardado.
// Nada da rotina vai para log ou para drive_rename_error com nome de cliente/arquivo: só códigos.
// Falha num arquivo não interrompe os outros e fica registrada (só o código, sem dados pessoais). Só erro 4xx do Google
// (fora limite de taxa) conta para as MAX_FALHAS_NOME_DRIVE falhas; 5xx e tempo esgotado ficam para a próxima.
//
// EPIC-031 S-3 (pedido do dono de 26/11: "todos os arquivos enviados […] devem ser automaticamente renomeados"): arquivo
// que a tela mostra, com id do Drive inequívoco e SEM linha em project_documents (antigos que só existem no JSON) é
// ADOTADO: a rotina lê o arquivo no Drive (existe, fora da lixeira, pode renomear), cria a linha (status 'substituted',
// para não mexer no checklist nem na lista de documentos da Maquete 3D; marca adopted_from_list_at) sob as mesmas travas.
// O item da lista NÃO é alterado na adoção (o vínculo é o drive_file_id da linha: a tela trata `documentId` como arquivo
// enviado pelo sistema e mostraria "Excluir"). Na execução seguinte o arquivo segue o fluxo normal de renomeação.
// Precisa da migração 0176; sem ela, a adoção é pulada e o resto segue igual.
import { sql } from "drizzle-orm";
import { getDb } from "./db.js";
import { comPrazoNoDrive, driveConfigured, lerArquivoNoDrive, trocarNomeNoDrive, type ArquivoNoDrive } from "./drive-documents.js";
import { ErroDrive } from "../shared/drive-erro.js";
import { PROJECT_TYPE_LABELS } from "../shared/operacional.js";
import { clienteCurtoArquivoProjeto, ehNomePadraoArquivoProjeto, nomePadraoArquivoProjeto, nomesPadraoArquivosProjeto, projectChecklist, type ProjectCheck } from "../shared/projeto-documentos.js";

export const LOTE_NOMES_DRIVE = 25;
/** Depois de tantas falhas no mesmo arquivo, a rotina deixa de tentar (fica registrado em drive_rename_error). */
export const MAX_FALHAS_NOME_DRIVE = 5;
/**
 * Adoção: tempo esgotado / 5xx SEGUIDOS (sem nenhum sucesso ou outro erro no meio) que fazem a rotina desistir do arquivo
 * (re-revisão do portão de QA de 01/12: uma adoção presa assim gastava 8 s em toda execução, para sempre). 10 = dois dias de
 * cron da tarde (5 execuções por dia).
 */
export const MAX_TEMPORARIAS_ADOCAO = 10;
/** Prazo máximo de cada chamada ao Drive (leitura e troca do nome). */
export const PRAZO_ARQUIVO_DRIVE_MS = 8_000;
/** Espera máxima por uma trava do banco (lock_timeout de cada transação). */
export const ESPERA_TRAVA_MS = 2_000;
/**
 * Pior caso de um arquivo: leitura no Drive + 2 transações × 2 travas (advisory + linha do projeto) + troca no Drive.
 * O lote só começa um arquivo se esse tempo inteiro ainda couber no prazo.
 */
export const ORCAMENTO_ARQUIVO_MS = 2 * PRAZO_ARQUIVO_DRIVE_MS + 4 * ESPERA_TRAVA_MS;
/**
 * Pior caso de uma ADOÇÃO: leitura no Drive + 1 transação × 2 travas = 12 s. A renomeação do adotado fica para a execução
 * seguinte (com o orçamento normal), para a adoção caber mesmo quando o cron tem menos de 24 s (portão de QA de 30/11).
 */
export const ORCAMENTO_ADOCAO_MS = PRAZO_ARQUIVO_DRIVE_MS + 2 * ESPERA_TRAVA_MS;
/** Rede de segurança: nenhuma consulta das transações da rotina passa disto (as esperas de trava já param em 2 s). */
export const LIMITE_CONSULTA_MS = 3_000;

type Linhas<T> = { rows: T[] };
type Doc = {
  id: number; project_id: number; original_name: string; canonical_name: string; drive_file_id: string; drive_rename_failures: number;
  drive_renamed_at: Date | string | null; drive_name_before: string | null; drive_name_before_origem: string | null;
  drive_name_target: string | null; drive_patch_attempted: boolean | null; drive_rename_error: string | null;
  /** Último nome que SABEMOS ser um PATCH nosso aplicado no Drive (lido lá e reconhecido), enquanto o alvo já é outro. */
  drive_name_applied: string | null;
};
type Projeto = { id: number; client_name: string | null; types: string | null; checklist: string | null; files: string | null };
type Revisao = { id: number; project_id: number; deliveries: string | null };
type Arquivo = { documentId?: number; driveFileId?: string; url?: string; itemId?: string | null; kind?: string | null; version?: number | null; name?: string | null; originalName?: string | null };
type Entrega = { documentId?: number; driveFileId?: string; url?: string; nome?: string; nomeOriginal?: string; versao?: number; tipo?: string };

/** Onde o nome mostrado está guardado: posição no JSON `files` do projeto ou numa entrega de revisão. */
type Origem = { tipo: "arquivo"; indice: number } | { tipo: "entrega"; revisaoId: number; indice: number };
type Alvo = { doc: Doc; nome: string; origem: Origem };
/** Arquivo que a tela mostra e que nenhum registro reconhece (candidato à adoção, se tudo for inequívoco). */
type SemRegistro = {
  origem: Origem; nome: string; antigo: boolean; temDocumentId: boolean;
  /** id do Drive inequívoco (campo `driveFileId` e/ou link do Drive com padrão conhecido, sem contradição); senão undefined */
  fileId?: string;
  /** chave crua do arquivo (para contar repetições na tela), mesmo quando o id não é inequívoco */
  chave?: string;
  itemId: string; kind: "pdf" | "editable"; versao: number | null; nomeLista: string; nomeOriginal: string | null; url: string | null;
};
type Adocao = SemRegistro & { projetoId: number; tentativas: number; ultimoErro: string | null };

export interface ResumoNomesDrive {
  conferir: boolean;
  /** Arquivos antigos (nome ainda calculado na tela) com registro, a renomear/gravar (antes deste lote). */
  pendentes: number;
  renomeados: number;
  /** Já tinham o nome padrão no Drive: só o registro e a lista foram gravados. */
  jaEstavam: number;
  /** Na lixeira do Drive ou sem permissão de renomear: não tocados. */
  naoTocados: number;
  /** Erro 4xx do Google (fora limite de taxa): conta para as MAX_FALHAS_NOME_DRIVE falhas do arquivo. */
  falhas: number;
  /** Erro 5xx ou tempo esgotado: registrado, mas não conta como falha do arquivo; tenta na próxima execução. */
  falhasTemporarias: number;
  /** Desistidos depois de MAX_FALHAS_NOME_DRIVE falhas. */
  desistidos: number;
  /** O nome da tela já é de outro arquivo do projeto no Drive: fica para a próxima execução (nunca dois iguais). */
  colisoes: number;
  /** Mudou entre a leitura e a gravação (ex.: alguém enviou/apagou arquivo): fica para a próxima execução. */
  mudaram: number;
  /** Projeto ocupado por outra gravação por mais de 2 s (lock_timeout): pulado nesta execução, sem contar falha. */
  ocupados: number;
  /** Registros que a tela não mostra (ou que não batem com o arquivo da tela): nunca renomeados. */
  semVinculoNaTela: number;
  /** Arquivos da tela sem registro, com id do Drive inequívoco, que a rotina vai adotar (antes deste lote). */
  aAdotar: number;
  /** Adotados neste lote (linha criada no registro; a lista da tela não muda). São renomeados a partir da execução seguinte. */
  adotados: number;
  /**
   * Arquivos da tela sem registro que NUNCA são adotados: id do Drive ausente/ambíguo, o mesmo arquivo do Drive duas vezes
   * na tela (no mesmo projeto ou em outro), id já registrado (qualquer projeto/status), `documentId` que não bate com
   * registro nenhum, documento nativo do Google (docs.google.com), ou já gravado no padrão.
   */
  naoAdotaveis: number;
  /** Sem a migração 0176 a adoção não roda (o resto segue igual). */
  adocaoPulada?: "sem_migracao_0176";
  /** Ainda falta algum lote. */
  restante: boolean;
  /** Só no modo "conferir": até 10 exemplos antes → depois. */
  exemplos?: { id: number; antes: string; depois: string }[];
  pulado?: "drive_nao_configurado";
}

export interface DependenciasNomesDrive {
  configurado: () => Promise<boolean>;
  /** Só leitura (GET). `prazoMs`: no máximo PRAZO_ARQUIVO_DRIVE_MS (a chamada é cancelada ao passar disso). */
  ler: (fileId: string, prazoMs: number) => Promise<ArquivoNoDrive>;
  /** Só a troca do nome (PATCH). Mesmo limite de prazo. */
  trocar: (fileId: string, nome: string, prazoMs: number) => Promise<void>;
  agora: () => number;
}
const reais = (): DependenciasNomesDrive => ({
  configurado: driveConfigured,
  ler: (id, prazoMs) => comPrazoNoDrive(prazoMs, () => lerArquivoNoDrive(id)),
  trocar: (id, nome, prazoMs) => comPrazoNoDrive(prazoMs, () => trocarNomeNoDrive(id, nome)),
  agora: Date.now,
});

const lista = <T,>(v: string | null | undefined): T[] => { try { const x = JSON.parse(v || "[]"); return Array.isArray(x) ? x : []; } catch { return []; } };
const idDaUrl = (url?: string) => (url ? /\/file\/d\/([^/?#]+)/.exec(url)?.[1] : undefined);
const minusculo = (s: string) => s.toLowerCase();
/** Formato de id de arquivo do Drive (os reais têm de 25 a 44 caracteres). */
const ID_DRIVE = /^[A-Za-z0-9_-]{20,200}$/;
/**
 * Id do Drive de um item da tela, só se for INEQUÍVOCO: o campo `driveFileId` e/ou o link `https://drive.google.com/file/d/<id>`.
 * Link que não é desse formato (inclusive documento nativo em docs.google.com), link sem id, ou os dois apontando para
 * arquivos diferentes → undefined (nunca adota).
 */
export function idDriveInequivoco(ref: { driveFileId?: unknown; url?: unknown }): string | undefined {
  const campo = typeof ref.driveFileId === "string" && ref.driveFileId.trim() ? ref.driveFileId.trim() : undefined;
  if (ref.driveFileId != null && typeof ref.driveFileId !== "string") return undefined;
  let daUrl: string | undefined;
  if (typeof ref.url === "string" && ref.url.trim()) {
    let u: URL;
    try { u = new URL(ref.url.trim()); } catch { return undefined; }
    // só arquivo comum do Drive: documento nativo do Google (docs.google.com) não informa tamanho e nunca seria adotado
    if (u.protocol !== "https:" || u.hostname !== "drive.google.com") return undefined;
    daUrl = /^\/file\/d\/([^/?#]+)/.exec(u.pathname)?.[1];
    if (!daUrl) return undefined;
  } else if (ref.url != null && typeof ref.url !== "string") return undefined;
  if (campo && daUrl && campo !== daUrl) return undefined;
  const id = campo ?? daUrl;
  return id && ID_DRIVE.test(id) ? id : undefined;
}
const tipoDoArquivo = (kind: unknown, nome: string): "pdf" | "editable" => (kind === "pdf" || kind === "editable" ? kind : /\.pdf$/i.test(nome) ? "pdf" : "editable");

/**
 * Nomes da tela de um projeto e, para cada arquivo ANTIGO com registro, o alvo (doc, nome, onde está guardado).
 * `mostrados` = todos os nomes que a tela mostra no projeto (lista + revisões), para conferir colisões.
 */
function planoDoProjeto(projeto: Projeto, revisoes: Revisao[], docs: Doc[]): { alvos: Alvo[]; mostrados: { nome: string; docId?: number }[]; vinculados: Set<number>; semRegistro: SemRegistro[] } {
  const porId = new Map(docs.map(d => [d.id, d]));
  const porArquivo = new Map(docs.map(d => [d.drive_file_id, d]));
  const docDe = (ref: { documentId?: number; driveFileId?: string; url?: string }) => {
    const arquivo = ref.driveFileId || idDaUrl(ref.url);
    const doc = (ref.documentId ? porId.get(ref.documentId) : undefined) ?? (arquivo ? porArquivo.get(arquivo) : undefined);
    // o registro precisa reconhecer o arquivo da tela: mesmo projeto (garantido pelo filtro) e mesmo arquivo do Drive
    return doc && (!arquivo || arquivo === doc.drive_file_id) ? doc : undefined;
  };
  const alvos: Alvo[] = [];
  const mostrados: { nome: string; docId?: number }[] = [];
  const vinculados = new Set<number>();
  const vezes = new Map<number, number>();
  const semRegistro: SemRegistro[] = [];
  type Ref = { documentId?: unknown; driveFileId?: unknown; url?: unknown };
  const anotar = (doc: Doc | undefined, nome: string, origem: Origem, antigo: boolean, ref?: Ref, dados?: Omit<SemRegistro, "origem" | "nome" | "antigo" | "temDocumentId" | "fileId" | "chave">) => {
    mostrados.push({ nome, docId: doc?.id });
    if (!doc) {
      if (ref && dados) {
        const chave = (typeof ref.driveFileId === "string" && ref.driveFileId) || idDaUrl(typeof ref.url === "string" ? ref.url : undefined);
        semRegistro.push({ origem, nome, antigo, temDocumentId: ref.documentId != null, fileId: idDriveInequivoco(ref), chave: chave || undefined, ...dados });
      }
      return;
    }
    vinculados.add(doc.id);
    vezes.set(doc.id, (vezes.get(doc.id) ?? 0) + 1);
    if (antigo) alvos.push({ doc, nome, origem });
  };

  // igual a AdminProjetos.tsx
  const checklist = projectChecklist(lista<string>(projeto.types), lista<ProjectCheck>(projeto.checklist), PROJECT_TYPE_LABELS);
  const arquivos = lista<Arquivo>(projeto.files);
  const nomes = nomesPadraoArquivosProjeto(arquivos, { clientName: projeto.client_name, checklist });
  arquivos.forEach((a, i) => {
    const nomeLista = String(a.name ?? "");
    anotar(docDe(a), nomes[i], { tipo: "arquivo", indice: i }, !(a.originalName && ehNomePadraoArquivoProjeto(a.name)), a, {
      itemId: a.itemId || "legado", kind: tipoDoArquivo(a.kind, a.originalName || nomeLista), versao: a.version ?? null,
      nomeLista, nomeOriginal: a.originalName ?? null, url: a.url ?? null,
    });
  });

  // igual a ProjetoRevisoes.tsx: ordem da revisão no projeto pelos ids
  const ordem = new Map(revisoes.map(r => Number(r.id)).sort((a, b) => a - b).map((id, i) => [id, i + 1]));
  const cliente = clienteCurtoArquivoProjeto(projeto.client_name);
  for (const r of revisoes) {
    lista<Entrega>(r.deliveries).forEach((d, i) => {
      const gravado = !!d.nomeOriginal && ehNomePadraoArquivoProjeto(d.nome);
      const nome = gravado ? d.nome! : nomePadraoArquivoProjeto({ item: `Rev${ordem.get(Number(r.id)) ?? r.id}`, cliente, n: d.versao || 1, originalName: d.nomeOriginal || d.nome || "", mime: d.tipo === "pdf" ? "application/pdf" : "" });
      anotar(docDe(d), nome, { tipo: "entrega", revisaoId: Number(r.id), indice: i }, !gravado, d, {
        itemId: `revisao-${Number(r.id)}`, kind: tipoDoArquivo(d.tipo, d.nomeOriginal || d.nome || ""), versao: d.versao ?? null,
        nomeLista: String(d.nome ?? ""), nomeOriginal: d.nomeOriginal ?? null, url: d.url ?? null,
      });
    });
  }
  // registro que aparece duas vezes na tela: ambíguo, nunca renomeado
  return { alvos: alvos.filter(a => vezes.get(a.doc.id) === 1), mostrados, vinculados, semRegistro };
}

/**
 * O nome já é de OUTRO arquivo do projeto (no Drive, pelo registro, ou na tela)? `nomesGravados` = canonical_name de
 * TODOS os registros do projeto, de qualquer status: apagado ou ainda enviando também continua (ou vai estar) no Drive.
 */
type NomeGravado = { id: number; project_id: number; canonical_name: string; drive_name_target: string | null; drive_name_applied: string | null; drive_patch_attempted: boolean | null };
/**
 * Nomes que o arquivo de um registro tem (ou pode ter) no Drive: o do registro e, com a marca de PATCH tentado, o alvo e o
 * último PATCH nosso aplicado — um PATCH aplicado e não confirmado deixa o arquivo com esse nome no Drive enquanto o
 * `canonical_name` ainda é o antigo (portão de QA de 26/11: sem isto dois arquivos do projeto podiam ficar com o mesmo nome).
 */
const nomesNoDrive = (d: NomeGravado) => [d.canonical_name, ...(d.drive_patch_attempted === true ? [d.drive_name_target, d.drive_name_applied] : [])]
  .filter((x): x is string => !!x).map(minusculo);
function colide(alvo: Alvo, nomesGravados: NomeGravado[], mostrados: { nome: string; docId?: number }[]): boolean {
  const n = minusculo(alvo.nome);
  return nomesGravados.some(d => Number(d.id) !== alvo.doc.id && nomesNoDrive(d).includes(n))
    || mostrados.some(m => m.docId !== alvo.doc.id && minusculo(m.nome) === n);
}

/**
 * `contaFalha`: só erro 4xx do Google que não seja limite de taxa (429, ou 403 com motivo *rateLimit*) é falha DO ARQUIVO.
 * 5xx, tempo esgotado e erro sem código são do momento (Google ou rede) e não contam para a desistência.
 */
function codigoDoErro(e: unknown): { codigo: string; limiteDeTaxa: boolean; contaFalha: boolean } {
  if (e instanceof ErroDrive) {
    const limiteDeTaxa = e.status === 429 || /rateLimit/i.test(e.motivo || "");
    const contaFalha = !limiteDeTaxa && e.status >= 400 && e.status < 500;
    return { codigo: `${e.etapa}:${e.status}${e.motivo ? `:${e.motivo}` : ""}`.slice(0, 120), limiteDeTaxa, contaFalha };
  }
  return { codigo: e instanceof Error && e.name === "TimeoutError" ? "tempo_esgotado" : "falha", limiteDeTaxa: false, contaFalha: false };
}

/** SQLSTATE do erro do banco, direto do driver ou embrulhado pelo Drizzle em `cause`. */
function sqlstate(e: unknown): string | undefined {
  for (let x: unknown = e, i = 0; x && typeof x === "object" && i < 4; x = (x as { cause?: unknown }).cause, i++) {
    const c = (x as { code?: unknown }).code;
    if (typeof c === "string" && /^[0-9A-Z]{5}$/.test(c)) return c;
  }
  return undefined;
}
/** lock_timeout estourado (55P03). */
const travaOcupada = (e: unknown) => sqlstate(e) === "55P03";
/** statement_timeout estourado (57014). */
const consultaLenta = (e: unknown) => sqlstate(e) === "57014";
/**
 * Código do erro do banco para log, SEM a mensagem: o Drizzle põe os parâmetros da consulta (nomes de cliente e de
 * arquivo) na mensagem. Só o SQLSTATE (5 caracteres), direto ou em `cause`; senão um código fixo.
 */
export function codigoDeErroBanco(e: unknown): string {
  for (let x: unknown = e, i = 0; x && typeof x === "object" && i < 4; x = (x as { cause?: unknown }).cause, i++) {
    const c = (x as { code?: unknown }).code;
    if (typeof c === "string" && /^[0-9A-Z]{5}$/.test(c)) return `banco:${c}`;
  }
  return "falha";
}
const ate255 = (s: string | null | undefined) => (typeof s === "string" ? s.slice(0, 255) : null);
/**
 * O arquivo já está com `nome` porque um PATCH NOSSO foi aplicado numa passagem que não terminou? Exige a marca de PATCH
 * tentado, o mesmo alvo e um "antes" lido no Drive diferente do alvo. (A marca só sobrevive a sucesso, 5xx e tempo
 * esgotado; num 4xx ela é limpa.)
 */
function patchNossoAplicado(doc: Doc, nome: string): boolean {
  // o alvo ou o `drive_name_applied` (o alvo mudou, o PATCH novo não foi aplicado e o nome calculado VOLTOU ao anterior)
  return doc.drive_patch_attempted === true && (doc.drive_name_target === nome || doc.drive_name_applied === nome)
    && doc.drive_name_before_origem === "drive" && doc.drive_name_before != null && doc.drive_name_before !== nome;
}

type Executor = Pick<ReturnType<typeof getDb>, "execute">;
const DOCS_SQL = (projetoId?: number) => sql`SELECT id, project_id, original_name, canonical_name, drive_file_id, drive_rename_failures, drive_renamed_at, drive_name_before, drive_name_before_origem, drive_name_target, drive_patch_attempted, drive_rename_error, drive_name_applied FROM project_documents
  WHERE status IN ('active', 'substituted') AND drive_file_id IS NOT NULL AND drive_file_id <> ''
  ${projetoId === undefined ? sql`` : sql`AND project_id = ${projetoId}`} ORDER BY project_id, id`;
const lerDocs = async (db: Executor, projetoId?: number) => (await db.execute(DOCS_SQL(projetoId)) as unknown as Linhas<Doc>).rows;
/** Nomes gravados de TODOS os registros (qualquer status) dos projetos: base da conferência de colisão. */
const lerNomesGravados = async (db: Executor, ids: number[]) => ids.length
  ? (await db.execute(sql`SELECT id, project_id, canonical_name, drive_name_target, drive_name_applied, drive_patch_attempted FROM project_documents WHERE project_id IN (${sql.join(ids.map(id => sql`${id}`), sql`, `)})`) as unknown as Linhas<NomeGravado>).rows
  : [];
/** A migração 0176 (adoção) já foi aplicada? Sem ela a adoção é pulada e a renomeação segue como antes. */
async function temMigracaoAdocao(db: Executor): Promise<boolean> {
  const [r] = (await db.execute(sql`SELECT (to_regclass('project_document_adoption_attempts') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'project_documents' AND column_name = 'adopted_from_list_at')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'project_document_adoption_attempts' AND column_name = 'consecutive_temporary_failures')) AS ok`) as unknown as Linhas<{ ok: boolean }>).rows;
  return r?.ok === true;
}
const mesmaOrigem = (a: Origem, b: Origem) => a.tipo === b.tipo && a.indice === b.indice && (a.tipo !== "entrega" || (b.tipo === "entrega" && a.revisaoId === b.revisaoId));
const chaveDaTela = (s: SemRegistro) => s.fileId ?? s.chave;

/**
 * Confere (`conferir: true`, sem tocar no Drive nem no banco) ou renomeia um lote (até `limite`, dentro de `prazoMs`).
 */
export async function renomearDocumentosProjetoNoDrive(
  opcoes: { conferir: boolean; limite?: number; prazoMs?: number },
  deps: DependenciasNomesDrive = reais(),
): Promise<ResumoNomesDrive> {
  const inicio = deps.agora();
  const limite = Math.max(1, Math.min(opcoes.limite ?? LOTE_NOMES_DRIVE, 100));
  const prazoMs = opcoes.prazoMs ?? 30_000;
  const resumo: ResumoNomesDrive = { conferir: opcoes.conferir, pendentes: 0, renomeados: 0, jaEstavam: 0, naoTocados: 0, falhas: 0, falhasTemporarias: 0, desistidos: 0, colisoes: 0, mudaram: 0, ocupados: 0, semVinculoNaTela: 0, aAdotar: 0, adotados: 0, naoAdotaveis: 0, restante: false };
  if (!opcoes.conferir && !(await deps.configurado())) return { ...resumo, pulado: "drive_nao_configurado" };
  const db = getDb();
  const docs = await lerDocs(db);
  const comAdocao = await temMigracaoAdocao(db);
  if (!comAdocao) resumo.adocaoPulada = "sem_migracao_0176";
  // sem a adoção, só os projetos com registro (como antes); com ela, também os que mostram arquivo na lista ou na revisão
  const idsComDoc = Array.from(new Set(docs.map(d => Number(d.project_id))));
  const emLista = (ids: number[]) => sql.join(ids.map(id => sql`${id}`), sql`, `);
  const projetos = comAdocao
    ? (await db.execute(sql`SELECT p.id, p.client_name, p.types, p.checklist, p.files FROM operational_projects p
        WHERE COALESCE(p.files, '') NOT IN ('', '[]')
          OR EXISTS (SELECT 1 FROM project_revision_requests r WHERE r.project_id = p.id AND COALESCE(r.deliveries, '') NOT IN ('', '[]'))
          ${idsComDoc.length ? sql`OR p.id IN (${emLista(idsComDoc)})` : sql``}
        ORDER BY p.id`) as unknown as Linhas<Projeto>).rows
    : idsComDoc.length ? (await db.execute(sql`SELECT id, client_name, types, checklist, files FROM operational_projects WHERE id IN (${emLista(idsComDoc)})`) as unknown as Linhas<Projeto>).rows : [];
  if (!projetos.length) {
    resumo.semVinculoNaTela = docs.length;
    return resumo;
  }
  const idsProjetos = projetos.map(p => Number(p.id));
  const revisoes = (await db.execute(sql`SELECT id, project_id, deliveries FROM project_revision_requests WHERE project_id IN (${emLista(idsProjetos)}) ORDER BY id`) as unknown as Linhas<Revisao>).rows;

  // só no modo conferir: a conferência de colisão do modo de escrita é refeita sob a trava, com tudo relido
  const nomesGravados = opcoes.conferir ? await lerNomesGravados(db, idsProjetos) : [];
  // adoção: arquivos do Drive já registrados (QUALQUER status e projeto) e as tentativas que falharam antes do registro
  const registrados = comAdocao
    ? new Set((await db.execute(sql`SELECT DISTINCT drive_file_id FROM project_documents WHERE drive_file_id IS NOT NULL AND drive_file_id <> ''`) as unknown as Linhas<{ drive_file_id: string }>).rows.map(r => r.drive_file_id))
    : new Set<string>();
  const tentativas = comAdocao
    ? new Map((await db.execute(sql`SELECT drive_file_id, failures, last_error FROM project_document_adoption_attempts`) as unknown as Linhas<{ drive_file_id: string; failures: number; last_error: string | null }>).rows.map(r => [r.drive_file_id, r]))
    : new Map<string, { failures: number; last_error: string | null }>();

  const candidatos: Alvo[] = [];
  const semRegistro: (SemRegistro & { projetoId: number })[] = [];
  for (const projeto of projetos) {
    const docsDoProjeto = docs.filter(d => Number(d.project_id) === Number(projeto.id));
    const plano = planoDoProjeto(projeto, revisoes.filter(r => Number(r.project_id) === Number(projeto.id)), docsDoProjeto);
    const { alvos, vinculados, mostrados } = plano;
    resumo.semVinculoNaTela += docsDoProjeto.filter(d => !vinculados.has(d.id)).length;
    const gravadosDoProjeto = nomesGravados.filter(d => Number(d.project_id) === Number(projeto.id));
    for (const alvo of alvos) {
      if (Number(alvo.doc.drive_rename_failures) >= MAX_FALHAS_NOME_DRIVE) { resumo.desistidos++; continue; }
      if (opcoes.conferir && colide(alvo, gravadosDoProjeto, mostrados)) resumo.colisoes++;
      candidatos.push(alvo);
    }
    semRegistro.push(...plano.semRegistro.map(s => ({ ...s, projetoId: Number(projeto.id) })));
  }
  resumo.semVinculoNaTela += docs.filter(d => !projetos.some(p => Number(p.id) === Number(d.project_id))).length;

  // quem a rotina pode ADOTAR: arquivo antigo da tela, sem registro, com id do Drive inequívoco, que aparece UMA vez em todas
  // as telas e que nenhum registro (de qualquer projeto ou status) já tem
  const adocoes: Adocao[] = [];
  if (comAdocao) {
    const vezesNaTela = new Map<string, number>();
    for (const s of semRegistro) { const k = chaveDaTela(s); if (k) vezesNaTela.set(k, (vezesNaTela.get(k) ?? 0) + 1); }
    for (const s of semRegistro) {
      if (!s.antigo || s.temDocumentId || !s.fileId || (vezesNaTela.get(s.fileId) ?? 0) !== 1 || registrados.has(s.fileId)) { resumo.naoAdotaveis++; continue; }
      const t = tentativas.get(s.fileId);
      if (Number(t?.failures ?? 0) >= MAX_FALHAS_NOME_DRIVE) { resumo.desistidos++; continue; }
      adocoes.push({ ...s, tentativas: Number(t?.failures ?? 0), ultimoErro: t?.last_error ?? null });
    }
    // quem falhou antes vai para o fim (mesma regra dos registros)
    adocoes.sort((a, b) => a.tentativas - b.tentativas || (a.ultimoErro ? 1 : 0) - (b.ultimoErro ? 1 : 0) || a.projetoId - b.projetoId);
    resumo.aAdotar = adocoes.length;
  }

  // quem falhou antes vai para o fim: um arquivo com problema não trava o lote dos outros
  // Quem teve falha TEMPORÁRIA na última tentativa (drive_rename_error preenchido, sem contar para a desistência) também
  // vai para depois dos que nunca falharam, e esse grupo roda a cada hora — um arquivo que sempre esgota o tempo não
  // pode ficar sempre em primeiro e impedir os outros (achado do Codex no PR #346).
  const comErro = (a: Alvo) => (a.doc.drive_rename_error ? 1 : 0);
  // número da execução do cron: avança 1 a cada execução (5 por dia, em horas seguidas): dia × 5 + hora dá inteiros
  // consecutivos de um dia para o outro
  const execucao = Math.floor(inicio / 86_400_000) * 5 + (Math.floor(inicio / 3_600_000) % 24);
  // Re-revisão do QA (01/12): os dois grupos "que já falharam" (adoções e registros) se alternam na frente da fila, um por
  // execução. Quando os dois existem, cada grupo só vai na frente uma execução sim, outra não; o giro de cada grupo então
  // avança a cada DUAS execuções, para toda posição chegar a ser a primeira de uma execução em que o grupo vai na frente.
  const adocoesComFalha = adocoes.filter(a => a.tentativas > 0 || !!a.ultimoErro);
  const registrosComFalha = candidatos.some(c => Number(c.doc.drive_rename_failures) > 0 || !!c.doc.drive_rename_error);
  const alterna = adocoesComFalha.length > 0 && registrosComFalha;
  const passoDoGiro = alterna ? Math.floor(execucao / 2) : execucao;
  candidatos.sort((a, b) => Number(a.doc.drive_rename_failures) - Number(b.doc.drive_rename_failures) || comErro(a) - comErro(b) || a.doc.id - b.doc.id);
  const primeiroComErro = candidatos.findIndex(c => Number(c.doc.drive_rename_failures) === 0 && comErro(c) === 1);
  if (primeiroComErro >= 0) {
    let fim = primeiroComErro;
    while (fim < candidatos.length && Number(candidatos[fim].doc.drive_rename_failures) === 0 && comErro(candidatos[fim]) === 1) fim++;
    const grupo = candidatos.slice(primeiroComErro, fim);
    // toda posição do grupo chega a ser a primeira, qualquer que seja o tamanho dele
    const giro = passoDoGiro % grupo.length;
    candidatos.splice(primeiroComErro, grupo.length, ...grupo.slice(giro), ...grupo.slice(0, giro));
  }
  resumo.pendentes = candidatos.length;
  if (opcoes.conferir) {
    resumo.exemplos = candidatos.slice(0, 10).map(c => ({ id: c.doc.id, antes: c.doc.canonical_name, depois: c.nome }));
    resumo.restante = candidatos.length > 0 || adocoes.length > 0;
    return resumo;
  }

  let processados = 0;
  const projetosOcupados = new Set<number>();
  /** Prazo de uma chamada ao Drive agora: no máximo PRAZO_ARQUIVO_DRIVE_MS e nunca além do prazo do lote. */
  const prazoDrive = () => Math.max(1, Math.min(PRAZO_ARQUIVO_DRIVE_MS, prazoMs - (deps.agora() - inicio)));
  /** `naTroca`: o erro veio do PATCH (e não da leitura). */
  type Erro = { tipo: "erro"; codigo: string; limiteDeTaxa: boolean; contaFalha: boolean; naTroca: boolean };
  type Desfecho = { tipo: "renomeado" | "ja_estava" | "mudou" | "colisao" } | { tipo: "nao_tocado"; resultado: "lixeira" | "sem_permissao" } | Erro;

  /**
   * As travas de toda escrita da rotina: a MESMA do envio de arquivo (pg_advisory_xact_lock do projeto, como em
   * reservarDocumento) e a linha do projeto (FOR UPDATE), esperando no máximo ESPERA_TRAVA_MS. Devolve o projeto e as
   * revisões relidos.
   */
  async function travar(tx: Executor, projetoId: number): Promise<{ projeto?: Projeto; revs: Revisao[] }> {
    await tx.execute(sql.raw(`SET LOCAL lock_timeout = '${ESPERA_TRAVA_MS}ms'`));
    await tx.execute(sql.raw(`SET LOCAL statement_timeout = '${LIMITE_CONSULTA_MS}ms'`));
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`project-document:${projetoId}`}))`);
    const [projeto] = (await tx.execute(sql`SELECT id, client_name, types, checklist, files FROM operational_projects WHERE id = ${projetoId} FOR UPDATE`) as unknown as Linhas<Projeto>).rows;
    if (!projeto) return { revs: [] };
    const revs = (await tx.execute(sql`SELECT id, project_id, deliveries FROM project_revision_requests WHERE project_id = ${projetoId} ORDER BY id`) as unknown as Linhas<Revisao>).rows;
    return { projeto, revs };
  }
  /**
   * Sob as travas: relê tudo e confere que o nome da tela ainda é o mesmo e que não colide com nenhum registro do projeto.
   * Devolve o alvo relido (ou o motivo de não seguir).
   */
  type Conferido = { alvo: Alvo; projeto: Projeto; revs: Revisao[] };
  async function sobTrava<T>(tx: Executor, projetoId: number, docId: number, nome: string, fn: (c: Conferido) => Promise<T>): Promise<T | { tipo: "mudou" } | { tipo: "colisao" }> {
    const { projeto, revs } = await travar(tx, projetoId);
    if (!projeto) return { tipo: "mudou" };
    const plano = planoDoProjeto(projeto, revs, await lerDocs(tx, projetoId));
    const alvo = plano.alvos.find(a => a.doc.id === docId);
    if (!alvo || alvo.nome !== nome) return { tipo: "mudou" };
    if (colide(alvo, await lerNomesGravados(tx, [projetoId]), plano.mostrados)) return { tipo: "colisao" };
    return fn({ alvo, projeto, revs });
  }
  /** Nome que está hoje na lista da tela e se o original ainda falta (a rotina vai acrescentá-lo). */
  function naLista(c: Conferido): { nome: string | null; semOriginal: boolean } {
    if (c.alvo.origem.tipo === "arquivo") {
      const a = lista<Arquivo>(c.projeto.files)[c.alvo.origem.indice];
      return { nome: a.name ?? null, semOriginal: !a.originalName };
    }
    const { revisaoId, indice } = c.alvo.origem;
    const d = lista<Entrega>(c.revs.find(r => Number(r.id) === revisaoId)?.deliveries)[indice];
    return { nome: d.nome ?? null, semOriginal: !d.nomeOriginal };
  }

  /**
   * Renomeia (e grava) UM registro. Devolve "parar" quando o Google pede para parar o lote (limite de taxa).
   */
  async function renomearUm(candidato: Alvo): Promise<"parar" | void> {
    const projetoId = Number(candidato.doc.project_id);
    const docId = candidato.doc.id;
    const fileId = candidato.doc.drive_file_id;
    let desfecho: Desfecho;
    /** O nome lido no Drive é um PATCH nosso, aplicado numa passagem anterior para um alvo que depois mudou. */
    let alvoAnteriorAplicado: string | null = null;
    try {
      desfecho = await (async (): Promise<Desfecho> => {
        // 1. LER no Drive (sem trava): o nome atual, lixeira e permissão
        let info: ArquivoNoDrive;
        try { info = await deps.ler(fileId, prazoDrive()); }
        catch (e) { return { tipo: "erro", ...codigoDoErro(e), naTroca: false }; }
        if (info.lixeira) return { tipo: "nao_tocado", resultado: "lixeira" };
        const jaNoNovo = info.nome === candidato.nome;
        if (!jaNoNovo && !info.podeRenomear) return { tipo: "nao_tocado", resultado: "sem_permissao" };

        // 2. GUARDAR o "antes" e CONFIRMAR (transação própria, curta) ANTES de qualquer escrita no Drive.
        //    - Ainda não renomeado por nós (drive_renamed_at nulo) e o nome lido NÃO é o alvo: o "antes" do Drive é o
        //      nome lido AGORA (sobrescreve um "antes" de passagem anterior que não chegou ao fim — alguém pode ter
        //      renomeado à mão no meio); grava também o alvo e a marca de "PATCH tentado".
        //    - Já está com o nome novo: só é nosso se houver a marca, com o mesmo alvo e um "antes" lido no Drive
        //      diferente dele (PATCH aplicado numa passagem que não terminou). Sem isso, alguém renomeou à mão (ou já
        //      estava): o "antes" segue a regra do registro (canonical_name anterior, ESTIMADO) e marca/alvo são limpos.
        //    - Já renomeado por nós antes (drive_renamed_at preenchido): o "antes" fica como está (COALESCE).
        const guardado = await db.transaction(tx => sobTrava(tx, projetoId, docId, candidato.nome, async c => {
          const l = naLista(c);
          const doc = c.alvo.doc;
          let antes = doc.drive_name_before, origem = doc.drive_name_before_origem;
          let alvoDrive = doc.drive_name_target, marca = doc.drive_patch_attempted;
          let aplicado = doc.drive_name_applied;
          if (!jaNoNovo) {
            // o nome lido é um PATCH NOSSO já aplicado para um alvo anterior (o nome da tela mudou depois): o "antes"
            // real continua o guardado; só o alvo muda
            // (ou o `drive_name_applied`: o alvo já tinha mudado e o PATCH para o alvo novo não foi aplicado — 5xx —,
            // então o Drive continua com o nome do PATCH anterior; Codex #346)
            const lidoEhPatchNosso = doc.drive_patch_attempted === true
              && ((doc.drive_name_target != null && info.nome === doc.drive_name_target) || (doc.drive_name_applied != null && info.nome === doc.drive_name_applied));
            if (lidoEhPatchNosso) alvoAnteriorAplicado = info.nome;
            aplicado = lidoEhPatchNosso ? ate255(info.nome) : null;
            if (doc.drive_renamed_at == null && !lidoEhPatchNosso) { antes = ate255(info.nome); origem = "drive"; }
            alvoDrive = ate255(candidato.nome); marca = true;
          } else if (doc.drive_renamed_at == null && !patchNossoAplicado(doc, candidato.nome)) {
            antes = doc.canonical_name !== candidato.nome ? ate255(doc.canonical_name) : null;
            origem = antes ? "registro" : null;
            alvoDrive = null; marca = null; aplicado = null;
          }
          // já está com o nome novo e é um PATCH nosso (pelo alvo ou pelo `drive_name_applied`): o alvo passa a ser este nome
          else if (jaNoNovo && patchNossoAplicado(doc, candidato.nome)) alvoDrive = ate255(candidato.nome);
          await tx.execute(sql`UPDATE project_documents SET
            drive_name_before = ${antes}, drive_name_before_origem = ${origem},
            drive_name_target = ${alvoDrive}, drive_patch_attempted = ${marca}, drive_name_applied = ${aplicado},
            canonical_name_before = COALESCE(canonical_name_before, canonical_name),
            list_name_before = COALESCE(list_name_before, ${ate255(l.nome)}),
            list_original_added = COALESCE(list_original_added, ${l.semOriginal})
            WHERE id = ${docId}`);
          return { tipo: "guardado" as const };
        }));
        if (guardado.tipo !== "guardado") return guardado;

        // 3. RENOMEAR (se preciso) e GRAVAR o nome nos três lugares, de novo sob a trava e com tudo conferido.
        //    Erro do Drive → nada é gravado aqui (o "antes" já está confirmado).
        return db.transaction(tx => sobTrava(tx, projetoId, docId, candidato.nome, async (c): Promise<Desfecho> => {
          const { alvo, projeto, revs } = c;
          if (!jaNoNovo) {
            try { await deps.trocar(fileId, alvo.nome, prazoDrive()); }
            catch (e) { return { tipo: "erro", ...codigoDoErro(e), naTroca: true }; }
          }
          // grava (congela) o nome mostrado: a tela passa a mostrar este nome como "gravado", sem recalcular
          // (updated_at do projeto/pedido não muda: não é atividade de ninguém)
          if (alvo.origem.tipo === "arquivo") {
            const arquivos = lista<Arquivo>(projeto.files);
            const a = arquivos[alvo.origem.indice];
            arquivos[alvo.origem.indice] = { ...a, name: alvo.nome, originalName: a.originalName || alvo.doc.original_name };
            await tx.execute(sql`UPDATE operational_projects SET files = ${JSON.stringify(arquivos)} WHERE id = ${projetoId}`);
          } else {
            const { revisaoId, indice } = alvo.origem;
            const entregas = lista<Entrega>(revs.find(r => Number(r.id) === revisaoId)!.deliveries);
            const d = entregas[indice];
            entregas[indice] = { ...d, nome: alvo.nome, nomeOriginal: d.nomeOriginal || alvo.doc.original_name };
            await tx.execute(sql`UPDATE project_revision_requests SET deliveries = ${JSON.stringify(entregas)} WHERE id = ${revisaoId}`);
          }
          // "já estava" com a marca de PATCH tentado para este alvo e o nome REAL anterior lido numa passagem antes (banco
          // falhou depois do PATCH, ou o tempo esgotou com o Google já tendo aplicado): o Drive FOI renomeado por nós.
          // Sem a marca (alguém renomeou à mão): não é atribuído à rotina.
          const fomosNos = !jaNoNovo || patchNossoAplicado(alvo.doc, alvo.nome);
          // só o nome do Drive (canonical_name) muda no registro; original_name fica como estava
          await tx.execute(sql`UPDATE project_documents SET canonical_name = ${alvo.nome}, drive_rename_error = NULL, drive_name_applied = NULL,
            list_name_target = ${ate255(alvo.nome)},
            drive_renamed_at = ${!jaNoNovo ? sql`now()` : fomosNos ? sql`COALESCE(drive_renamed_at, now())` : sql`drive_renamed_at`},
            updated_at = now()
            WHERE id = ${docId}`);
          return { tipo: fomosNos ? "renomeado" : "ja_estava" };
        }));
      })();
    } catch (e) {
      if (consultaLenta(e)) {
        // statement_timeout (também depois de um PATCH): a transação foi desfeita; o "antes" e a marca já estavam
        // confirmados, então a passagem seguinte completa. Falha temporária deste arquivo; o lote segue.
        console.error("[projetos/nome-drive] documento", docId, "banco:57014");
        resumo.falhasTemporarias++;
        await db.execute(sql`UPDATE project_documents SET drive_rename_error = 'banco:57014' WHERE id = ${docId}`).catch(() => undefined);
        return;
      }
      if (!travaOcupada(e)) throw e;
      projetosOcupados.add(projetoId);
      resumo.ocupados++;
      return;
    }
    switch (desfecho.tipo) {
      case "renomeado": resumo.renomeados++; break;
      case "ja_estava": resumo.jaEstavam++; break;
      case "mudou": resumo.mudaram++; break;
      case "colisao":
        resumo.colisoes++;
        // fica marcado (só o código) para ir para depois dos que nunca falharam: arquivos presos em colisão não podem
        // ocupar o lote inteiro em toda execução (Codex #346). Não conta para a desistência.
        await db.execute(sql`UPDATE project_documents SET drive_rename_error = 'colisao' WHERE id = ${docId}`);
        break;
      case "nao_tocado":
        resumo.naoTocados++;
        await db.execute(sql`UPDATE project_documents SET drive_rename_failures = drive_rename_failures + 1, drive_rename_error = ${desfecho.resultado} WHERE id = ${docId}`);
        break;
      case "erro":
        console.error("[projetos/nome-drive] documento", docId, desfecho.codigo);
        if (desfecho.naTroca && (desfecho.contaFalha || desfecho.limiteDeTaxa)) {
          // PATCH recusado (4xx, inclusive limite de taxa): NÃO foi aplicado — limpa o "antes" do Drive, o alvo e a
          // marca (a passagem seguinte lê de novo). Só se a rotina ainda não renomeou este arquivo antes.
          // Exceção (Codex #346): o arquivo está com um nome que um PATCH NOSSO anterior aplicou — o "antes" real e a
          // marca continuam valendo; só o alvo volta a ser o que está de fato no Drive.
          if (alvoAnteriorAplicado) {
            await db.execute(sql`UPDATE project_documents SET drive_name_target = ${alvoAnteriorAplicado} WHERE id = ${docId} AND drive_renamed_at IS NULL`);
          } else {
            await db.execute(sql`UPDATE project_documents SET drive_name_before = NULL, drive_name_before_origem = NULL,
              drive_name_target = NULL, drive_patch_attempted = NULL, drive_name_applied = NULL WHERE id = ${docId} AND drive_renamed_at IS NULL`);
          }
        }
        if (desfecho.limiteDeTaxa) return "parar"; // limite de taxa do Google: para o lote sem contar como falha do arquivo
        if (!desfecho.contaFalha) {
          // 5xx / tempo esgotado: registra o código, sem contar para a desistência
          resumo.falhasTemporarias++;
          await db.execute(sql`UPDATE project_documents SET drive_rename_error = ${desfecho.codigo} WHERE id = ${docId}`);
          break;
        }
        resumo.falhas++;
        await db.execute(sql`UPDATE project_documents SET drive_rename_failures = drive_rename_failures + 1, drive_rename_error = ${desfecho.codigo} WHERE id = ${docId}`);
        break;
    }
  }

  /**
   * ADOTA um arquivo da tela sem registro (EPIC-031 S-3). Antes de criar qualquer coisa, LÊ o arquivo no Drive: tem de
   * existir, estar fora da lixeira, poder ser renomeado e informar o tamanho. Falha (só o código) fica em
   * project_document_adoption_attempts, com a mesma regra de desistência da renomeação. Depois, numa transação sob as
   * mesmas travas: relê tudo, confere que o item ainda é o mesmo, que o arquivo do Drive aparece UMA vez na tela e que
   * nenhum registro (de qualquer projeto ou status) nem outra tela já o tem; cria a linha (status 'substituted', marca
   * adopted_from_list_at). Nada é apagado nem alterado (nem o item da lista). Renomeado na execução seguinte.
   */
  async function adotarUm(a: Adocao): Promise<"parar" | void> {
    const fileId = a.fileId!;
    // `conta`: falha do arquivo (conta para as MAX_FALHAS_NOME_DRIVE e zera a sequência de temporárias). Senão é temporária
    // (5xx, tempo esgotado, consulta lenta): soma na sequência e, ao chegar a MAX_TEMPORARIAS_ADOCAO seguidas, a rotina desiste.
    // nunca derruba o lote: se a gravação da tentativa falhar, só o código do erro vai para o log
    const registrar = (codigo: string, conta: boolean) => db.execute(sql`INSERT INTO project_document_adoption_attempts (drive_file_id, project_id, failures, consecutive_temporary_failures, last_error, updated_at)
      VALUES (${fileId}, ${a.projetoId}, ${conta ? 1 : 0}, ${conta ? 0 : 1}, ${codigo.slice(0, 120)}, now())
      ON CONFLICT (drive_file_id) DO UPDATE SET
        failures = CASE WHEN ${conta} THEN project_document_adoption_attempts.failures + 1
          WHEN project_document_adoption_attempts.consecutive_temporary_failures + 1 >= ${MAX_TEMPORARIAS_ADOCAO} THEN GREATEST(project_document_adoption_attempts.failures, ${MAX_FALHAS_NOME_DRIVE})
          ELSE project_document_adoption_attempts.failures END,
        consecutive_temporary_failures = CASE WHEN ${conta} THEN 0 ELSE project_document_adoption_attempts.consecutive_temporary_failures + 1 END,
        last_error = EXCLUDED.last_error, updated_at = now()`)
      .then(() => undefined, (e: unknown) => { console.error("[projetos/nome-drive] tentativa de adoção no projeto", a.projetoId, codigoDeErroBanco(e)); });
    let info: ArquivoNoDrive;
    try { info = await deps.ler(fileId, prazoDrive()); }
    catch (e) {
      const c = codigoDoErro(e);
      console.error("[projetos/nome-drive] adoção no projeto", a.projetoId, c.codigo);
      if (c.limiteDeTaxa) return "parar";
      if (c.contaFalha) resumo.falhas++; else resumo.falhasTemporarias++;
      await registrar(c.codigo, c.contaFalha);
      return;
    }
    const tamanhoOk = typeof info.tamanho === "number" && Number.isSafeInteger(info.tamanho) && info.tamanho > 0 && info.tamanho <= 2_147_483_647;
    const motivo = info.lixeira ? "lixeira" : !info.podeRenomear ? "sem_permissao" : !tamanhoOk ? "sem_tamanho" : null;
    if (motivo) { resumo.naoTocados++; await registrar(motivo, true); return; }
    let r: { tipo: "adotado" } | { tipo: "mudou" } | { tipo: "conflito" };
    try {
      r = await db.transaction(async (tx): Promise<typeof r> => {
        const { projeto, revs } = await travar(tx, a.projetoId);
        if (!projeto) return { tipo: "mudou" };
        const plano = planoDoProjeto(projeto, revs, await lerDocs(tx, a.projetoId));
        const s = plano.semRegistro.find(x => mesmaOrigem(x.origem, a.origem));
        if (!s || s.fileId !== fileId || s.nome !== a.nome || !s.antigo || s.temDocumentId) return { tipo: "mudou" };
        if (plano.semRegistro.filter(x => chaveDaTela(x) === fileId).length !== 1) return { tipo: "conflito" };
        const ja = (await tx.execute(sql`SELECT id FROM project_documents WHERE drive_file_id = ${fileId} LIMIT 1`) as unknown as Linhas<{ id: number }>).rows;
        if (ja.length) return { tipo: "conflito" };
        // o mesmo arquivo do Drive na tela de OUTRO projeto (lista ou entrega), relido aqui dentro: ambíguo, não adota.
        // strpos (sem curinga): na dúvida (texto que só contém o id), também não adota.
        const outro = (await tx.execute(sql`SELECT 1 AS x FROM operational_projects WHERE id <> ${a.projetoId} AND strpos(COALESCE(files, ''), ${fileId}) > 0
          UNION ALL SELECT 1 FROM project_revision_requests WHERE project_id <> ${a.projetoId} AND strpos(COALESCE(deliveries, ''), ${fileId}) > 0 LIMIT 1`) as unknown as Linhas<{ x: number }>).rows;
        if (outro.length) return { tipo: "conflito" };
        // versão: a da lista (ou 1); se já existir registro com o mesmo item/tipo/versão, a seguinte livre (índice único)
        const itemId = s.itemId.slice(0, 100);
        const v0 = typeof s.versao === "number" && Number.isSafeInteger(s.versao) && s.versao > 0 ? s.versao : 1;
        const [v] = (await tx.execute(sql`SELECT COALESCE(bool_or(version = ${v0}), false) AS ocupada, COALESCE(max(version), 0)::int AS maxima
          FROM project_documents WHERE project_id = ${a.projetoId} AND item_id = ${itemId} AND kind = ${s.kind}`) as unknown as Linhas<{ ocupada: boolean; maxima: number }>).rows;
        const versao = v?.ocupada ? Number(v.maxima) + 1 : v0;
        const original = ate255(s.nomeOriginal || s.nomeLista || info.nome || fileId)!;
        // canonical_name = o nome que o arquivo TEM no Drive agora (é a base da conferência de colisão)
        const canonico = ate255(info.nome || s.nomeLista || original)!;
        const mime = info.mime || (s.kind === "pdf" ? "application/pdf" : "application/octet-stream");
        await tx.execute(sql`INSERT INTO project_documents (project_id, revision_id, item_id, kind, original_name, canonical_name, mime, size, version,
            drive_file_id, url, status, uploaded_by_user_id, adopted_from_list_at, created_at, updated_at)
          VALUES (${a.projetoId}, ${a.origem.tipo === "entrega" ? a.origem.revisaoId : null}, ${itemId}, ${s.kind}, ${original}, ${canonico}, ${mime}, ${info.tamanho!}, ${versao},
            ${fileId}, ${s.url}, 'substituted', NULL, now(), now(), now())`);
        // o item da tela NÃO muda: o vínculo é o drive_file_id da linha (o plano reconhece o arquivo por ele). Gravar
        // `documentId` no item faria a tela mostrar "Excluir" e a exclusão recalcular o checklist (portão de QA de 30/11).
        return { tipo: "adotado" };
      });
    } catch (e) {
      if (consultaLenta(e)) {
        console.error("[projetos/nome-drive] adoção no projeto", a.projetoId, "banco:57014");
        resumo.falhasTemporarias++;
        await registrar("banco:57014", false);
        return;
      }
      // índice único (outra gravação no meio, apesar da trava): nada foi criado; fica para a próxima
      if (sqlstate(e) === "23505") { resumo.mudaram++; return; }
      if (travaOcupada(e)) { projetosOcupados.add(a.projetoId); resumo.ocupados++; return; }
      // erro inesperado: nada foi criado (a transação foi desfeita). Só o código vai para o log e para a tentativa; conta
      // para a desistência e o lote segue.
      const codigo = codigoDeErroBanco(e);
      console.error("[projetos/nome-drive] adoção no projeto", a.projetoId, codigo);
      resumo.falhas++;
      await registrar(codigo, true);
      return;
    }
    if (r.tipo === "mudou") { resumo.mudaram++; return; }
    if (r.tipo === "conflito") { resumo.naoAdotaveis++; return; }
    resumo.adotados++;
  }

  // Ordem (portão de QA de 30/11: a adoção tem vaga garantida em toda execução, e um registro preso — tempo esgotado
  // toda vez — não a impede): adoções que nunca falharam, registros que nunca falharam e, depois, os dois grupos "que já
  // falharam" (adoções, que giram; registros, com o grupo que gira) alternando quem vai na frente a cada execução
  // (re-revisão de 01/12: nenhum grupo passa fome). Cada item conta no limite do lote.
  const limpo = (a: Alvo) => Number(a.doc.drive_rename_failures) === 0 && !a.doc.drive_rename_error;
  const adocaoLimpa = (a: Adocao) => a.tentativas === 0 && !a.ultimoErro;
  type ItemFila = { tipo: "renomear"; alvo: Alvo } | { tipo: "adotar"; adocao: Adocao };
  const ren = (l: Alvo[]): ItemFila[] => l.map(alvo => ({ tipo: "renomear", alvo }));
  const ado = (l: Adocao[]): ItemFila[] => l.map(adocao => ({ tipo: "adotar", adocao }));
  const giroAdocoes = adocoesComFalha.length ? passoDoGiro % adocoesComFalha.length : 0;
  const grupo3 = ado([...adocoesComFalha.slice(giroAdocoes), ...adocoesComFalha.slice(0, giroAdocoes)]);
  const grupo4 = ren(candidatos.filter(a => !limpo(a)));
  const fila: ItemFila[] = [
    ...ado(adocoes.filter(adocaoLimpa)), ...ren(candidatos.filter(limpo)),
    ...(execucao % 2 === 0 ? [...grupo3, ...grupo4] : [...grupo4, ...grupo3]),
  ];
  for (const item of fila) {
    if (processados >= limite) break;
    // só começa um arquivo se ainda couber o pior caso inteiro dele (uma adoção, 12 s, pode caber onde uma renomeação, 24 s, não cabe)
    const orcamento = item.tipo === "adotar" ? ORCAMENTO_ADOCAO_MS : ORCAMENTO_ARQUIVO_MS;
    if (deps.agora() - inicio + orcamento > prazoMs) continue;
    const projetoId = item.tipo === "adotar" ? item.adocao.projetoId : Number(item.alvo.doc.project_id);
    if (projetosOcupados.has(projetoId)) continue;
    processados++;
    if (item.tipo === "renomear") {
      if ((await renomearUm(item.alvo)) === "parar") processados = limite;
      continue;
    }
    if ((await adotarUm(item.adocao)) === "parar") processados = limite;
  }
  resumo.restante = resumo.pendentes + resumo.aAdotar - resumo.renomeados - resumo.jaEstavam > 0;
  return resumo;
}

/** Resposta do cron no modo "um dia só conferindo": SÓ contagens (nunca os exemplos, que têm nome de cliente). */
export type ConferenciaNomesDriveCron = Pick<ResumoNomesDrive, "conferir" | "pendentes" | "semVinculoNaTela" | "desistidos" | "colisoes" | "aAdotar" | "naoAdotaveis" | "adocaoPulada">;

/**
 * Dentro do cron que já existe (avisos da Dolores da tarde, 15h–19h de Brasília; sem cron novo e sem botão novo): um lote
 * por execução, só com o segredo do cron (`autorizado` = cronAutorizado do cabeçalho, conferido por quem chama) e com o
 * tempo que sobra. Sem nada pendente, é uma leitura do banco e mais nada. Nunca lança nem muda a resposta do cron.
 * Só ESCREVE (Drive e banco) com `PROJETOS_NOME_DRIVE_ESCREVER=1`; sem ela, só confere e devolve contagens.
 */
export async function renomearNomesDriveNoCron(autorizado: boolean, prazoMs: number, deps?: DependenciasNomesDrive): Promise<ResumoNomesDrive | ConferenciaNomesDriveCron | { pulado: true } | { erro: true }> {
  if (!autorizado || prazoMs < 3_000) return { pulado: true };
  try {
    if (process.env.PROJETOS_NOME_DRIVE_ESCREVER !== "1") {
      const r = await renomearDocumentosProjetoNoDrive({ conferir: true }, deps);
      return { conferir: true, pendentes: r.pendentes, semVinculoNaTela: r.semVinculoNaTela, desistidos: r.desistidos, colisoes: r.colisoes,
        aAdotar: r.aAdotar, naoAdotaveis: r.naoAdotaveis, ...(r.adocaoPulada ? { adocaoPulada: r.adocaoPulada } : {}) };
    }
    return await renomearDocumentosProjetoNoDrive({ conferir: false, limite: LOTE_NOMES_DRIVE, prazoMs }, deps);
  } catch (e) {
    // ex.: migração 0175 ainda não aplicada (coluna ausente) — fica para a próxima execução
    // só o código: a mensagem do Drizzle traz os parâmetros da consulta (nomes de cliente e de arquivo)
    console.error("[projetos/nome-drive]", codigoDeErroBanco(e));
    return { erro: true };
  }
}
