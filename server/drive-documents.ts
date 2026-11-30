import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, createSign } from "node:crypto";
import { descreverErroDrive, ErroDrive, lerCorpoErroGoogle, type EtapaDrive } from "../shared/drive-erro.js";
import { caminhoImovel, caminhoMedicoesObra, CHAVE_RAIZ, nomeArquivo, nomeFotoImovel, pastaLegada, PASTAS_IMOVEL, PROPRIEDADE_PASTA, type PastaAlvo } from "../shared/drive-estrutura.js";
import { FONTES_ARQUIVOS, type DestinoDrive } from "./drive-arquivos.js";
import { caminhoDocumentoCliente, destinoDocumentoEstudo } from "./drive-pastas.js";
import { conexaoOAuth, tokenOAuth } from "./google-drive-oauth.js";

const scope = "https://www.googleapis.com/auth/drive";
let cachedToken: { value: string; expiresAt: number } | undefined;

/**
 * De onde vêm os arquivos: a conta Google do dono conectada em Configurações
 * (OAuth — preferida) ou a conta de serviço das variáveis de ambiente (legado).
 */
export type FonteDrive = { modo: "oauth"; rootFolder: string; email: string | null } | { modo: "conta_servico"; rootFolder: string };

function contaServicoConfigurada(): boolean {
  return Boolean(process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_DRIVE_PRIVATE_KEY && process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID);
}

async function fontes(): Promise<FonteDrive[]> {
  const lista: FonteDrive[] = [];
  const oauth = await conexaoOAuth();
  if (oauth) lista.push({ modo: "oauth", ...oauth });
  if (contaServicoConfigurada()) lista.push({ modo: "conta_servico", rootFolder: process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID! });
  return lista;
}

export async function fonteDrive(): Promise<FonteDrive | null> {
  return (await fontes())[0] ?? null;
}

export async function driveConfigured(): Promise<boolean> {
  return Boolean(await fonteDrive());
}

async function fonteObrigatoria(): Promise<FonteDrive> {
  const f = await fonteDrive();
  if (!f) throw new Error("Google Drive da Prospecta não configurado");
  return f;
}

function contaServico() {
  return {
    email: process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL!,
    privateKey: process.env.GOOGLE_DRIVE_PRIVATE_KEY!.replace(/\\n/g, "\n"),
  };
}

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString("base64url");
}

async function accessToken(fonte: FonteDrive): Promise<string> {
  // o token da conta do dono também respeita o prazo do `comPrazoNoDrive` (QA R2 M2); fora dele, sem sinal, como antes
  if (fonte.modo === "oauth") return tokenOAuth(false, sinalDoDrive.getStore());
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const { email, privateKey } = contaServico();
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(JSON.stringify({ iss: email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const assertion = `${unsigned}.${signer.sign(privateKey).toString("base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", ...(sinalDoDrive.getStore() ? { signal: sinalDoDrive.getStore() } : {}),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) {
    const { motivo, detalhe } = lerCorpoErroGoogle(await response.json().catch(() => null));
    throw new ErroDrive("autenticacao", response.status, motivo, detalhe);
  }
  const body = await response.json() as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("Google OAuth não retornou token");
  cachedToken = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return cachedToken.value;
}

/**
 * Sinal de cancelamento das chamadas ao Drive feitas dentro de `comPrazoNoDrive` (EPIC-025: a PCI gerada pela Dolores
 * tem orçamento de tempo). Fora dele, nada muda: as chamadas seguem sem prazo, como antes.
 */
const sinalDoDrive = new AsyncLocalStorage<AbortSignal>();
export function comPrazoNoDrive<T>(prazoMs: number, fn: () => Promise<T>): Promise<T> {
  return sinalDoDrive.run(AbortSignal.timeout(Math.max(1, Math.floor(prazoMs))), fn);
}

async function driveFetch(fonte: FonteDrive, url: string, init: RequestInit = {}, etapa: EtapaDrive = "pasta"): Promise<Response> {
  const token = await accessToken(fonte);
  const sinal = init.signal ?? sinalDoDrive.getStore();
  const response = await fetch(url, { ...init, ...(sinal ? { signal: sinal } : {}), headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    const { motivo, detalhe } = lerCorpoErroGoogle(await response.json().catch(() => null));
    throw new ErroDrive(etapa, response.status, motivo, detalhe);
  }
  return response;
}

function escapeSearch(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

const PASTA_MIME = "application/vnd.google-apps.folder";

interface ArquivoDrive { id: string; name?: string; parents?: string[]; mimeType?: string; appProperties?: Record<string, string> }

/**
 * Pasta do sistema achada pela etiqueta interna (appProperties), não pelo nome:
 * se o nome exibido mudou (cliente renomeado), renomeia; se está em outro
 * lugar, move para `parent`. Só cria quando não existe nenhuma.
 */
async function pastaGerenciada(fonte: FonteDrive, parent: string, alvo: PastaAlvo): Promise<string> {
  const query = new URLSearchParams({
    q: `appProperties has { key='${PROPRIEDADE_PASTA}' and value='${escapeSearch(alvo.chave)}' } and mimeType = '${PASTA_MIME}' and trashed = false`,
    fields: "files(id,name,parents)",
    orderBy: "createdTime",
    pageSize: "10",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  const found = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files?${query}`);
  const existente = ((await found.json()) as { files?: ArquivoDrive[] }).files?.[0];
  if (existente) {
    const params = new URLSearchParams({ supportsAllDrives: "true", fields: "id" });
    const pais = existente.parents ?? [];
    if (!pais.includes(parent)) {
      params.set("addParents", parent);
      if (pais.length) params.set("removeParents", pais.join(","));
    }
    if (existente.name !== alvo.nome || !pais.includes(parent)) {
      await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existente.id)}?${params}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: alvo.nome }),
      });
    }
    return existente.id;
  }
  const created = await driveFetch(fonte, "https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: alvo.nome, mimeType: PASTA_MIME, parents: [parent], appProperties: { [PROPRIEDADE_PASTA]: alvo.chave } }),
  });
  return ((await created.json()) as { id: string }).id;
}

/** Cache por execução do "Organizar Drive": etiqueta → id da pasta já conferida. */
export type CachePastas = Map<string, string>;

async function pastaDoCaminho(fonte: FonteDrive, raiz: string, caminho: PastaAlvo[], cache?: CachePastas): Promise<string> {
  let atual = raiz;
  for (const alvo of caminho) {
    const conhecida = cache?.get(alvo.chave);
    if (conhecida) { atual = conhecida; continue; }
    atual = await pastaGerenciada(fonte, atual, alvo);
    cache?.set(alvo.chave, atual);
  }
  return atual;
}

async function assertNotPublic(fonte: FonteDrive, fileId: string, etapa: EtapaDrive = "permissoes"): Promise<void> {
  const response = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(type)&supportsAllDrives=true`, {}, etapa);
  const result = await response.json() as { permissions?: { type: string }[] };
  if (result.permissions?.some(permission => permission.type === "anyone")) {
    throw new Error("Pasta do Google Drive com acesso público; upload recusado");
  }
}

export function documentHash(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export interface DocumentoClienteDrive {
  leadId: number;
  serviceId: number | null;
  /** Tipo do documento (rg, cnh…) ou categoria fixa (juridico, financiamento_checklist). */
  categoria: string;
  /** Texto do nome do arquivo: "RG", "Contrato CT-12 assinado"… */
  rotulo: string;
  nomeOriginal: string | null;
  mimeType: string;
  data: Buffer;
}

/** Clientes/<Nome (nº id)>/<Área>/<Rótulo — dd-mm-aaaa.ext> */
export async function uploadPrivateDocument(doc: DocumentoClienteDrive): Promise<string> {
  const fonte = await fonteObrigatoria();
  const root = await prepararRaiz(fonte);
  const pasta = await pastaDoCaminho(fonte, root, await caminhoDocumentoCliente(doc.leadId, doc.serviceId, doc.categoria));
  await assertNotPublic(fonte, pasta);
  return uploadToFolder(fonte, pasta, nomeArquivo(doc.rotulo, new Date(), doc.nomeOriginal, doc.mimeType), doc.mimeType, doc.data);
}

/** Incorporação/<Estudo (nº id)>/<Etapa>/<Documento — dd-mm-aaaa.ext> */
export async function uploadPrivateIncorporationDocument(studyId: number, itemId: string, name: string, mimeType: string, data: Buffer): Promise<string> {
  const fonte = await fonteObrigatoria();
  const root = await prepararRaiz(fonte);
  const destino = await destinoDocumentoEstudo(studyId, itemId);
  const pasta = await pastaDoCaminho(fonte, root, destino.caminho);
  await assertNotPublic(fonte, pasta);
  return uploadToFolder(fonte, pasta, nomeArquivo(destino.rotulo, new Date(), name, mimeType), mimeType, data);
}

/** Obras/<Obra (nº id)>/Medições CAIXA/<Rótulo — dd-mm-aaaa.ext> (PCI original e medições preenchidas). */
export async function uploadArquivoMedicaoObra(obra: { id: number; titulo: string }, doc: { rotulo: string; nomeOriginal: string; mime: string; data: Buffer }): Promise<string> {
  const fonte = await fonteObrigatoria();
  const root = await prepararRaiz(fonte);
  const pasta = await pastaDoCaminho(fonte, root, caminhoMedicoesObra({ id: obra.id, numero: obra.id, nome: obra.titulo }));
  await assertNotPublic(fonte, pasta);
  return uploadToFolder(fonte, pasta, nomeArquivo(doc.rotulo, new Date(), doc.nomeOriginal, doc.mime), doc.mime, doc.data);
}

/**
 * Pedido de 15/10: Imóveis/<Título (nº id)>/ com o checklist fixo de pastas
 * (01 - Fotos, 02 - Documentos, 03 - Plantas, 04 - Propostas). Devolve a pasta
 * de fotos já criada/renomeada.
 */
async function pastaFotosImovel(fonte: FonteDrive, imovel: { id: number; titulo: string }): Promise<string> {
  const root = await prepararRaiz(fonte);
  const base = { id: imovel.id, numero: imovel.id, nome: imovel.titulo };
  let fotos = "";
  for (const p of PASTAS_IMOVEL) {
    const id = await pastaDoCaminho(fonte, root, caminhoImovel(base, p.chave));
    if (p.chave === "fotos") fotos = id;
  }
  await assertNotPublic(fonte, fotos);
  return fotos;
}

/** Grava as fotos do imóvel em "01 - Fotos" como "Foto NN — dd-mm-aaaa.ext"; devolve os IDs na mesma ordem. */
export async function uploadFotosImovel(imovel: { id: number; titulo: string }, fotos: { ordem: number; mime: string; data: Buffer }[]): Promise<string[]> {
  const fonte = await fonteObrigatoria();
  const pasta = await pastaFotosImovel(fonte, imovel);
  const ids: string[] = [];
  for (const f of fotos) ids.push(await uploadToFolder(fonte, pasta, nomeFotoImovel(f.ordem, new Date(), f.mime), f.mime, f.data));
  return ids;
}

/** Mantém a numeração das fotos igual à ordem do anúncio (e a pasta com o título atual). */
export async function organizarFotosImovel(imovel: { id: number; titulo: string }, fotos: { driveFileId: string; mime: string; criadaEm: Date }[]): Promise<void> {
  if (!fotos.length) return;
  const fonte = await fonteObrigatoria();
  const pasta = await pastaFotosImovel(fonte, imovel);
  for (let i = 0; i < fotos.length; i++) await moverArquivo(fonte, fotos[i].driveFileId, pasta, nomeFotoImovel(i + 1, fotos[i].criadaEm, fotos[i].mime));
}

/** Foto retirada do anúncio vai para a lixeira do Drive (recuperável por 30 dias). */
export async function enviarParaLixeira(fileId: string): Promise<void> {
  const fonte = await fonteObrigatoria();
  await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=id`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }),
  });
}

async function uploadToFolder(fonte: FonteDrive, categoryFolder: string, name: string, mimeType: string, data: Buffer): Promise<string> {
  const metadata = JSON.stringify({ name, parents: [categoryFolder] });
  const session = await driveFetch(fonte, "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id&supportsAllDrives=true", {
    method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mimeType, "X-Upload-Content-Length": String(data.length) }, body: metadata,
  }, "upload");
  const location = session.headers.get("location");
  if (!location || new URL(location).hostname !== "www.googleapis.com") throw new Error("Sessão de upload do Google Drive inválida");
  const response = await driveFetch(fonte, location, {
    method: "PUT", headers: { "Content-Type": mimeType, "Content-Length": String(data.length) }, body: Uint8Array.from(data),
  }, "upload");
  const result = await response.json() as { id?: string };
  if (!result.id) throw new Error("Google Drive não retornou referência do arquivo");
  return result.id;
}

/** Lê pela fonte atual; arquivo gravado antes por outra fonte (ex.: conta de serviço) é lido por ela. */
export async function readPrivateDocument(fileId: string): Promise<Buffer> {
  const lista = await fontes();
  if (!lista.length) throw new Error("Google Drive da Prospecta não configurado");
  let ultimoErro: unknown;
  for (const fonte of lista) {
    try {
      const response = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {}, "leitura");
      return Buffer.from(await response.arrayBuffer());
    } catch (erro) { ultimoErro = erro; }
  }
  throw ultimoErro;
}

/** Lê só um trecho do arquivo (cabeçalho Range): anexos grandes são lidos em partes. */
export async function readPrivateDocumentRange(fileId: string, inicio: number, fim: number): Promise<Buffer> {
  const lista = await fontes();
  if (!lista.length) throw new Error("Google Drive da Prospecta não configurado");
  let ultimoErro: unknown;
  for (const fonte of lista) {
    try {
      const response = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        { headers: { Range: `bytes=${inicio}-${fim - 1}` } }, "leitura");
      const data = Buffer.from(await response.arrayBuffer());
      // servidor que ignora o Range devolve o arquivo inteiro (200): recorta aqui
      return response.status === 206 ? data : data.subarray(inicio, fim);
    } catch (erro) { ultimoErro = erro; }
  }
  throw ultimoErro;
}

export interface DiagnosticoDrive {
  configurado: boolean;
  ok: boolean;
  /** "oauth" = conta Google do dono conectada em Configurações; "conta_servico" = legado. */
  modo: FonteDrive["modo"] | null;
  /** Conta Google conectada (só no modo OAuth). */
  email: string | null;
  /** Pasta raiz dentro de um Drive compartilhado (Workspace); fora dele contas de serviço não têm espaço. */
  driveCompartilhado: boolean | null;
  etapas: { etapa: string; ok: boolean }[];
  explicacao: string | null;
}

/**
 * Teste real, em etapas: autenticação, pasta raiz, permissões e gravação de um
 * arquivo de 1 KB que é apagado logo depois. Devolve o motivo exato da falha.
 */
export async function diagnosticarDrive(): Promise<DiagnosticoDrive> {
  const etapas: DiagnosticoDrive["etapas"] = [];
  const fonte = await fonteDrive();
  if (!fonte) return { configurado: false, ok: false, modo: null, email: null, driveCompartilhado: null, etapas, explicacao: descreverErroDrive(new Error("não configurado")) };
  const email = fonte.modo === "oauth" ? fonte.email : null;
  let driveCompartilhado: boolean | null = null;
  try {
    if (fonte.modo === "oauth") { await tokenOAuth(true); etapas.push({ etapa: `Autorização da conta Google${email ? ` (${email})` : ""}`, ok: true }); }
    else { cachedToken = undefined; await accessToken(fonte); etapas.push({ etapa: "Autenticação da conta de serviço", ok: true }); }
    const root = fonte.rootFolder;
    const meta = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(root)}?fields=id,driveId,mimeType,trashed,capabilities(canAddChildren)&supportsAllDrives=true`, {}, "pasta_raiz");
    const info = await meta.json() as { driveId?: string; mimeType?: string; trashed?: boolean; capabilities?: { canAddChildren?: boolean } };
    if (fonte.modo === "conta_servico") driveCompartilhado = Boolean(info.driveId);
    if (info.mimeType !== "application/vnd.google-apps.folder") throw new Error("O ID configurado não é uma pasta");
    if (info.trashed) throw new ErroDrive("pasta_raiz", 404, "notFound", "pasta na lixeira");
    if (info.capabilities?.canAddChildren === false) throw new ErroDrive("pasta_raiz", 403, "insufficientFilePermissions", undefined);
    etapas.push({ etapa: "Acesso à pasta raiz", ok: true });
    await assertNotPublic(fonte, root, "pasta_raiz");
    etapas.push({ etapa: "Pasta privada (sem link público)", ok: true });
    const teste = await uploadToFolder(fonte, root, `teste-conexao-${Date.now()}.txt`, "text/plain", Buffer.alloc(1024, 46));
    await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(teste)}?supportsAllDrives=true`, { method: "DELETE" }, "upload").catch(() => undefined);
    etapas.push({ etapa: "Gravação de arquivo de teste", ok: true });
    await prepararRaiz(fonte);
    let pendentes = 0;
    if (ultimaOrganizacao) {
      const o = ultimaOrganizacao;
      pendentes = o.falhas;
      ultimaOrganizacao = null;
      etapas.push({
        etapa: `Organização das pastas: ${o.arquivosMovidos} arquivo(s) movido(s), ${o.pastasRemovidas} pasta(s) antiga(s) enviada(s) para a lixeira${o.ignorados ? `, ${o.ignorados} não encontrado(s) no Drive` : ""}${o.falhas ? `, ${o.falhas} pendente(s) — será tentado de novo` : ""}`,
        ok: o.falhas === 0,
      });
    }
    if (pendentes) {
      return { configurado: true, ok: false, modo: fonte.modo, email, driveCompartilhado, etapas,
        explicacao: `O Google Drive está funcionando e os novos arquivos são gravados normalmente, mas ${pendentes} arquivo(s) antigo(s) ainda não foram reorganizados. O sistema tenta de novo no próximo envio ou no próximo teste.` };
    }
    return { configurado: true, ok: true, modo: fonte.modo, email, driveCompartilhado, etapas, explicacao: null };
  } catch (error) {
    return { configurado: true, ok: false, modo: fonte.modo, email, driveCompartilhado, etapas, explicacao: descreverErroDrive(error) };
  }
}

/**
 * Tenta gravar no Google Drive. Se o Drive não estiver configurado ou recusar
 * (sem espaço, sem permissão, API desligada…), devolve `driveFileId: null` e o
 * motivo legível; quem chama guarda o arquivo no banco. O upload nunca se perde.
 */
export async function tryDriveUpload(upload: () => Promise<string>): Promise<{ driveFileId: string | null; note: string | null }> {
  if (!(await driveConfigured())) return { driveFileId: null, note: null };
  try {
    return { driveFileId: await upload(), note: null };
  } catch (error) {
    const note = descreverErroDrive(error);
    // Só etapa/código/motivo do Google: sem token, chave ou conteúdo do arquivo.
    console.error("[drive] gravação recusada; arquivo guardado no banco:", error instanceof Error ? error.message : "erro desconhecido");
    return { driveFileId: null, note };
  }
}

// ─── Organização das pastas ──────────────────────────────────────────────────

export interface ResultadoOrganizacao { arquivosMovidos: number; falhas: number; pastasRemovidas: number; /** Arquivo que não existe mais no Drive (apagado pelo dono ou de outra conta). */ ignorados: number }

const preparacoes = new Map<string, Promise<string>>();

/**
 * Na primeira vez que o sistema usa uma pasta raiz (ou depois da troca para
 * esta estrutura), reorganiza o que já estava gravado e marca a raiz com a
 * etiqueta interna. Se algum arquivo não puder ser movido, não marca: a
 * próxima gravação tenta de novo.
 */
async function prepararRaiz(fonte: FonteDrive): Promise<string> {
  const root = fonte.rootFolder;
  let pronta = preparacoes.get(root);
  if (!pronta) {
    pronta = (async () => {
      await assertNotPublic(fonte, root, "pasta_raiz");
      const info = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(root)}?fields=appProperties&supportsAllDrives=true`, {}, "pasta_raiz");
      const { appProperties } = await info.json() as ArquivoDrive;
      if (appProperties?.[PROPRIEDADE_PASTA] === CHAVE_RAIZ) return root;
      const resultado = await reorganizar(fonte, root).catch((erro) => {
        console.error("[drive] organização das pastas falhou:", erro instanceof Error ? erro.message : "erro desconhecido");
        return { arquivosMovidos: 0, falhas: 1, pastasRemovidas: 0, ignorados: 0 };
      });
      if (!resultado.falhas) {
        await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(root)}?supportsAllDrives=true&fields=id`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appProperties: { [PROPRIEDADE_PASTA]: CHAVE_RAIZ } }),
        }, "pasta_raiz");
      }
      ultimaOrganizacao = resultado;
      // Com pendências a raiz fica sem etiqueta e a próxima gravação tenta de novo.
      if (resultado.falhas) preparacoes.delete(root);
      return root;
    })();
    preparacoes.set(root, pronta);
    pronta.catch(() => preparacoes.delete(root));
  }
  return pronta;
}

let ultimaOrganizacao: ResultadoOrganizacao | null = null;

/** Move e renomeia um arquivo; devolve false quando já estava no lugar certo (ou o dono o pôs na lixeira). */
async function moverArquivo(fonte: FonteDrive, fileId: string, destino: string, nome: string): Promise<boolean> {
  const r = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=name,parents,trashed&supportsAllDrives=true`, {}, "leitura");
  const info = await r.json() as ArquivoDrive & { trashed?: boolean };
  if (info.trashed) return false;
  const pais = info.parents ?? [];
  if (pais.length === 1 && pais[0] === destino && info.name === nome) return false;
  const params = new URLSearchParams({ supportsAllDrives: "true", fields: "id" });
  if (!pais.includes(destino)) params.set("addParents", destino);
  const remover = pais.filter((p) => p !== destino);
  if (remover.length) params.set("removeParents", remover.join(","));
  await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nome }),
  });
  return true;
}

async function filhos(fonte: FonteDrive, pasta: string): Promise<ArquivoDrive[]> {
  const query = new URLSearchParams({
    q: `'${escapeSearch(pasta)}' in parents and trashed = false`,
    fields: "files(id,name,mimeType,appProperties)", pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
  });
  const r = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files?${query}`);
  return ((await r.json()) as { files?: ArquivoDrive[] }).files ?? [];
}

/** Manda para a lixeira do Drive pastas antigas sem nenhum arquivo dentro (nunca apaga arquivo). */
async function removerPastaVazia(fonte: FonteDrive, pasta: string): Promise<{ vazia: boolean; removidas: number }> {
  let vazia = true;
  let removidas = 0;
  for (const item of await filhos(fonte, pasta)) {
    if (item.mimeType !== PASTA_MIME) { vazia = false; continue; }
    const sub = await removerPastaVazia(fonte, item.id);
    removidas += sub.removidas;
    if (!sub.vazia) vazia = false;
  }
  if (vazia) {
    await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(pasta)}?supportsAllDrives=true&fields=id`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }),
    });
    removidas += 1;
  }
  return { vazia, removidas };
}

/**
 * Move/renomeia tudo o que já está no Drive para o caminho certo (todas as
 * fontes de drive-arquivos.ts, inclusive as novas de 29/10) e manda para a
 * lixeira as pastas antigas vazias. Sem limite de tempo: usado na primeira vez
 * que a raiz é preparada; o "Organizar Drive" faz o mesmo em lotes com prazo.
 */
async function reorganizar(fonte: FonteDrive, root: string): Promise<ResultadoOrganizacao> {
  const resultado: ResultadoOrganizacao = { arquivosMovidos: 0, falhas: 0, pastasRemovidas: 0, ignorados: 0 };
  const cache: CachePastas = new Map();
  for (const origem of FONTES_ARQUIVOS) {
    let aposId = 0;
    for (;;) {
      const itens = await origem.noDrive(aposId, 200);
      if (!itens.length) break;
      for (const item of itens) {
        aposId = item.id;
        const r = await moverParaDestino(fonte, root, item.driveFileId, await item.destino(), cache);
        if (r === "movido") resultado.arquivosMovidos += 1;
        else if (r === "ignorado") resultado.ignorados += 1;
        else if (r === "falha") resultado.falhas += 1;
      }
    }
  }

  for (const item of await filhos(fonte, root)) {
    if (item.mimeType !== PASTA_MIME || !pastaLegada(item)) continue;
    try {
      resultado.pastasRemovidas += (await removerPastaVazia(fonte, item.id)).removidas;
    } catch {
      resultado.falhas += 1;
    }
  }
  return resultado;
}

/**
 * EPIC-031 S-2 (autorização do dono em 26/11/2026: "Pode renomear os arquivos do Google Drive sim"): troca SÓ o nome
 * de um arquivo de Projetos no Drive. Nunca mexe em conteúdo, pasta, permissão nem lixeira. Arquivo na lixeira ou sem
 * permissão de renomear não é tocado; nome já igual não faz chamada de escrita. Em DUAS chamadas separadas, para quem
 * chama poder guardar (e confirmar no banco) o nome que o arquivo tinha ANTES de qualquer escrita:
 *   - `lerArquivoNoDrive`: só leitura (GET de name, trashed, size, mimeType, capabilities.canRename);
 *   - `trocarNomeNoDrive`: só o PATCH do nome.
 */
/** `tamanho`/`mime`: só para a adoção de arquivo da lista sem registro (EPIC-031 S-3); nulos quando o Drive não informa. */
export type ArquivoNoDrive = { nome: string | null; lixeira: boolean; podeRenomear: boolean; tamanho?: number | null; mime?: string | null };
export async function lerArquivoNoDrive(fileId: string): Promise<ArquivoNoDrive> {
  const fonte = await fonteObrigatoria();
  const r = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=name,trashed,size,mimeType,capabilities(canRename)&supportsAllDrives=true`, {}, "leitura");
  const info = await r.json() as { name?: string; trashed?: boolean; size?: string; mimeType?: string; capabilities?: { canRename?: boolean } };
  const tamanho = typeof info.size === "string" && /^\d{1,15}$/.test(info.size) ? Number(info.size) : null;
  return { nome: typeof info.name === "string" ? info.name : null, lixeira: info.trashed === true, podeRenomear: info.capabilities?.canRename !== false,
    tamanho, mime: typeof info.mimeType === "string" ? info.mimeType.slice(0, 150) : null };
}
export async function trocarNomeNoDrive(fileId: string, nome: string): Promise<void> {
  const fonte = await fonteObrigatoria();
  await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=id`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nome }),
  }, "upload");
}

/** Portfólio por cliente/projeto/item. Sessão retomável; cada requisição leva até 1 MiB. */
export async function iniciarUploadProjetoDrive(doc: { projectId: string; clientId: string; clientName: string; projectName: string; itemId: string; itemName: string; kind: "editable" | "pdf"; name: string; canonicalName?: string; mime: string; size: number }): Promise<string> {
  const fonte = await fonteObrigatoria();
  const root = await prepararRaiz(fonte);
  const caminho: PastaAlvo[] = [
    { chave: "clientes", nome: "Clientes" },
    { chave: `cliente:${doc.clientId}`, nome: `${doc.clientName.replace(/[\\/\x00-\x1f]/g, " ").slice(0, 100)} (nº ${doc.clientId})` },
    { chave: `cliente:${doc.clientId}:projetos`, nome: "Projetos" },
    { chave: `cliente-${doc.clientId}-portfolio`, nome: "Portfólio de projetos" },
    { chave: `projeto-${doc.projectId}`, nome: `${doc.projectName.replace(/[\\/\x00-\x1f]/g, " ").slice(0, 100)} (nº ${doc.projectId})` },
    { chave: `projeto-${doc.projectId}-item-${doc.itemId}`, nome: doc.itemName.replace(/[\\/\x00-\x1f]/g, " ").slice(0, 100) },
  ];
  const pasta = await pastaDoCaminho(fonte, root, caminho);
  await assertNotPublic(fonte, pasta);
  const session = await driveFetch(fonte, "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id&supportsAllDrives=true", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Upload-Content-Type": doc.mime, "X-Upload-Content-Length": String(doc.size) },
    body: JSON.stringify({ name: doc.canonicalName || nomeArquivo(`${doc.itemName} — ${doc.kind === "pdf" ? "PDF" : "Editável"}`, new Date(), doc.name, doc.mime), parents: [pasta] }),
  }, "upload");
  const location = session.headers.get("location");
  if (!location || new URL(location).origin !== "https://www.googleapis.com" || !new URL(location).pathname.startsWith("/upload/drive/")) throw new Error("Sessão de upload inválida.");
  return location;
}

export async function enviarParteProjetoDrive(location: string, start: number, total: number, mime: string, bytes: Buffer): Promise<{ offset: number; driveFileId?: string }> {
  const url = new URL(location);
  if (url.origin !== "https://www.googleapis.com" || !url.pathname.startsWith("/upload/drive/")) throw new Error("Sessão de upload inválida.");
  const fonte = await fonteObrigatoria();
  const response = await fetch(location, {
    method: "PUT", headers: { Authorization: `Bearer ${await accessToken(fonte)}`, "Content-Type": mime, "Content-Length": String(bytes.length),
      "Content-Range": bytes.length ? `bytes ${start}-${start + bytes.length - 1}/${total}` : `bytes */${total}` },
    body: Uint8Array.from(bytes),
  });
  if (response.status === 308) {
    const range = /bytes=0-(\d+)/.exec(response.headers.get("range") || "");
    return { offset: range ? Number(range[1]) + 1 : 0 };
  }
  if (!response.ok) throw new Error(response.status === 404 ? "Envio expirado. Selecione o arquivo novamente." : "Falha no Google Drive. Tente continuar o envio.");
  const result = await response.json() as { id?: string };
  if (!result.id) throw new Error("Drive não confirmou o arquivo.");
  await assertNotPublic(fonte, result.id);
  return { offset: total, driveFileId: result.id };
}

// ─── Organização completa (pedido de 29/10) ──────────────────────────────────
// Primitivas usadas por drive-organizacao.ts (sincronizador) e pela lixeira das
// exclusões. Nunca exclusão permanente: só lixeira (recuperável por 30 dias).

type ResultadoMover = "movido" | "no_lugar" | "ignorado" | "falha";

async function moverParaDestino(fonte: FonteDrive, root: string, fileId: string, destino: DestinoDrive, cache?: CachePastas): Promise<ResultadoMover> {
  try {
    return (await moverArquivo(fonte, fileId, await pastaDoCaminho(fonte, root, destino.caminho, cache), destino.nome)) ? "movido" : "no_lugar";
  } catch (erro) {
    // Sem acesso ao arquivo (apagado no Drive ou gravado por outra conta): não há o que mover.
    if (erro instanceof ErroDrive && erro.status === 404 && erro.etapa === "leitura") return "ignorado";
    console.error("[drive] arquivo não reorganizado:", erro instanceof Error ? erro.message : "erro desconhecido");
    return "falha";
  }
}

/** Grava um arquivo em qualquer caminho da estrutura (cria/renomeia as pastas pela etiqueta). */
export async function uploadArquivoNoCaminho(destino: DestinoDrive, mime: string, data: Buffer, cache?: CachePastas): Promise<string> {
  const fonte = await fonteObrigatoria();
  const root = await prepararRaiz(fonte);
  const pasta = await pastaDoCaminho(fonte, root, destino.caminho, cache);
  if (!cache?.has(`publica:${pasta}`)) {
    await assertNotPublic(fonte, pasta);
    cache?.set(`publica:${pasta}`, "nao");
  }
  return uploadToFolder(fonte, pasta, destino.nome, mime, data);
}

/** Move/renomeia um arquivo já no Drive para o caminho certo. */
export async function moverArquivoParaDestino(fileId: string, destino: DestinoDrive, cache?: CachePastas): Promise<ResultadoMover> {
  const fonte = await fonteObrigatoria();
  return moverParaDestino(fonte, await prepararRaiz(fonte), fileId, destino, cache);
}

async function pastasComEtiqueta(fonte: FonteDrive, chave: string): Promise<ArquivoDrive[]> {
  const query = new URLSearchParams({
    q: `appProperties has { key='${PROPRIEDADE_PASTA}' and value='${escapeSearch(chave)}' } and mimeType = '${PASTA_MIME}' and trashed = false`,
    fields: "files(id,name,parents,appProperties)", pageSize: "10", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
  });
  const r = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files?${query}`);
  return ((await r.json()) as { files?: ArquivoDrive[] }).files ?? [];
}

/** Pasta do sistema pela etiqueta (appProperties), sem criar. */
export async function pastaPorChave(chave: string): Promise<{ id: string; nome: string } | null> {
  const fonte = await fonteObrigatoria();
  const p = (await pastasComEtiqueta(fonte, chave))[0];
  return p ? { id: p.id, nome: p.name ?? "" } : null;
}

/** Ids dos arquivos (não pastas) dentro da pasta, em qualquer nível. */
export async function arquivosNaPasta(pastaId: string): Promise<string[]> {
  const fonte = await fonteObrigatoria();
  const ids: string[] = [];
  const visitar = async (pasta: string) => {
    for (const item of await filhosPaginados(fonte, pasta)) {
      if (item.mimeType === PASTA_MIME) await visitar(item.id);
      else ids.push(item.id);
    }
  };
  await visitar(pastaId);
  return ids;
}

async function filhosPaginados(fonte: FonteDrive, pasta: string): Promise<ArquivoDrive[]> {
  const todos: ArquivoDrive[] = [];
  let pageToken: string | undefined;
  do {
    const r = await listarFilhos(fonte, pasta, pageToken);
    todos.push(...r.itens);
    pageToken = r.proximaPagina ?? undefined;
  } while (pageToken);
  return todos;
}

async function listarFilhos(fonte: FonteDrive, pasta: string, pageToken?: string, somentePastas = false): Promise<{ itens: ArquivoDrive[]; proximaPagina: string | null }> {
  const query = new URLSearchParams({
    q: `'${escapeSearch(pasta)}' in parents and trashed = false${somentePastas ? ` and mimeType = '${PASTA_MIME}'` : ""}`,
    fields: "nextPageToken,files(id,name,mimeType,appProperties)", pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
    orderBy: "createdTime",
  });
  if (pageToken) query.set("pageToken", pageToken);
  const r = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files?${query}`);
  const corpo = (await r.json()) as { files?: ArquivoDrive[]; nextPageToken?: string };
  return { itens: corpo.files ?? [], proximaPagina: corpo.nextPageToken ?? null };
}

/**
 * Uma página das subpastas de uma categoria (Clientes, Obras…), com a etiqueta.
 * Categoria inexistente → lista vazia. Usado para achar pastas órfãs.
 */
export async function subpastasDaCategoria(chaveCategoria: string, pageToken?: string | null): Promise<{ pastas: { id: string; chave: string | null }[]; proximaPagina: string | null }> {
  const fonte = await fonteObrigatoria();
  // Só a categoria dentro da raiz atual (pasta de outra raiz/conta nunca é tocada).
  const categoria = (await pastasComEtiqueta(fonte, chaveCategoria)).find((p) => (p.parents ?? []).includes(fonte.rootFolder));
  if (!categoria) return { pastas: [], proximaPagina: null };
  const r = await listarFilhos(fonte, categoria.id, pageToken ?? undefined, true);
  return { pastas: r.itens.map((p) => ({ id: p.id, chave: p.appProperties?.[PROPRIEDADE_PASTA] ?? null })), proximaPagina: r.proximaPagina };
}

/**
 * Arquivo da pasta cujo nome começa com `prefixo` e cujo conteúdo é o mesmo
 * (MD5 do Drive = MD5 dos bytes do banco). Sem conteúdo igual, não adota nada:
 * uma versão antiga da PCI nunca é confundida com a atual.
 */
export async function arquivoNaPastaPorPrefixo(chavePasta: string, prefixo: string, md5: string): Promise<string | null> {
  const fonte = await fonteObrigatoria();
  const pasta = (await pastasComEtiqueta(fonte, chavePasta))[0];
  if (!pasta) return null;
  const query = new URLSearchParams({
    q: `'${escapeSearch(pasta.id)}' in parents and trashed = false and name contains '${escapeSearch(prefixo)}' and mimeType != '${PASTA_MIME}'`,
    fields: "files(id,name,md5Checksum)", pageSize: "50", orderBy: "createdTime desc", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
  });
  const r = await driveFetch(fonte, `https://www.googleapis.com/drive/v3/files?${query}`);
  const achado = (((await r.json()) as { files?: (ArquivoDrive & { md5Checksum?: string })[] }).files ?? [])
    .find((f) => (f.name ?? "").startsWith(prefixo) && f.md5Checksum === md5);
  return achado?.id ?? null;
}

/** Lixeira por id (arquivo ou pasta). Já apagado/sem acesso (404) conta como resolvido. */
export async function lixeiraPorId(id: string): Promise<void> {
  try {
    await enviarParaLixeira(id);
  } catch (erro) {
    if (erro instanceof ErroDrive && erro.status === 404) return;
    throw erro;
  }
}
