// EPIC-033 S-7b: o chat abre na mensagem mais recente e acompanha o que chega, sem atrapalhar "Carregar anteriores".
import { useCallback, useLayoutEffect, useRef, useState } from "react";

export type Medidas = { scrollTop: number; scrollHeight: number; clientHeight: number };
export type Estado = { primeiroId: number | null; ultimoId: number | null; alturaAntes: number; topoAntes: number };

/** Distância do fim (px) em que a pessoa ainda conta como "lendo o fim" da conversa. */
export const PERTO_DO_FIM = 80;

/**
 * Decide a nova rolagem depois de a lista mudar. `null` = não mexer.
 * - primeira carga (ou conversa trocada): vai ao fim;
 * - mensagem nova no fim: vai ao fim se a pessoa estava perto do fim (não arranca quem está lendo o histórico)
 *   ou se foi ela mesma que acabou de enviar (`forcar`);
 * - páginas anteriores entraram no começo: mantém na tela a mesma mensagem que estava (compensa a altura acrescentada).
 */
export function novaRolagem(antes: Estado, primeiroId: number | null, ultimoId: number | null, agora: Medidas, forcar = false): number | null {
  if (ultimoId === null) return null;
  const fim = Math.max(0, agora.scrollHeight - agora.clientHeight);
  if (antes.ultimoId === null) return fim;
  if (ultimoId !== antes.ultimoId) {
    const estavaPerto = antes.alturaAntes - antes.topoAntes - agora.clientHeight <= PERTO_DO_FIM;
    return estavaPerto || forcar ? fim : null;
  }
  if (primeiroId !== antes.primeiroId) return antes.topoAntes + (agora.scrollHeight - antes.alturaAntes);
  return null;
}

export function useRolarChatAoFim<T extends { id: number }>(mensagens: T[], chave?: string | number | null) {
  // Ref de função: a caixa do chat pode aparecer depois das mensagens (aba aberta mais tarde) e ainda assim abrir no fim.
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const vazio: Estado = { primeiroId: null, ultimoId: null, alturaAntes: 0, topoAntes: 0 };
  const estado = useRef<Estado>(vazio);
  const chaveAntes = useRef(chave);
  const elAntes = useRef<HTMLDivElement | null>(null);
  const forcar = useRef(false);
  useLayoutEffect(() => {
    if (!el) return;
    if (chaveAntes.current !== chave || elAntes.current !== el) {
      chaveAntes.current = chave;
      elAntes.current = el;
      estado.current = vazio;
    }
    const primeiroId = mensagens[0]?.id ?? null;
    const ultimoId = mensagens[mensagens.length - 1]?.id ?? null;
    const alvo = novaRolagem(estado.current, primeiroId, ultimoId, el, forcar.current);
    if (ultimoId !== estado.current.ultimoId) forcar.current = false;
    if (alvo !== null) el.scrollTop = alvo;
    estado.current = { primeiroId, ultimoId, alturaAntes: el.scrollHeight, topoAntes: el.scrollTop };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mensagens, el, chave]);
  // A posição que vale como "antes" é a do momento da próxima mudança: guarda a rolagem feita pela pessoa.
  const aoRolar = useCallback(() => {
    if (el) estado.current = { ...estado.current, alturaAntes: el.scrollHeight, topoAntes: el.scrollTop };
  }, [el]);
  /** Chamar ao enviar: a próxima mensagem que chegar no fim leva a caixa até ela. */
  const forcarFim = useCallback(() => { forcar.current = true; }, []);
  /** Chamar se o envio falhar: nada novo vai chegar por causa dele. */
  const cancelarFim = useCallback(() => { forcar.current = false; }, []);
  return { ref: setEl, aoRolar, forcarFim, cancelarFim };
}
