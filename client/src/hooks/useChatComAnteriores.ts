// EPIC-033 S-4 (C2/C3/C4): conversa em páginas. A consulta da tela traz sempre a página MAIS RECENTE (e continua sendo
// atualizada sozinha); "Carregar anteriores" busca a página antes da mensagem mais antiga mostrada e junta tudo, sem repetir.
// Depois da primeira página anterior, o que chega de novo também é juntado — assim nenhuma mensagem some entre as páginas.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type ComId = { id: number };
export type PaginaDeMensagens<T> = { mensagens: T[]; temAnteriores: boolean };

export function useChatComAnteriores<T extends ComId>(opcoes: {
  /** Página mais recente vinda da consulta da tela (ordem de leitura, da mais antiga para a mais nova). */
  recentes: PaginaDeMensagens<T> | undefined;
  /** Busca a página anterior à mensagem de id `antesDe`. */
  buscarAnteriores: (antesDe: number) => Promise<PaginaDeMensagens<T>>;
  /** Conversa aberta (trocar de conversa zera o que foi juntado). */
  chave: string | number | null;
  /** Ordem de leitura; padrão: pelo id (na mesma conversa, o id cresce com o tempo). */
  ordem?: (a: T, b: T) => number;
}) {
  const { recentes, buscarAnteriores, chave } = opcoes;
  const ordem = opcoes.ordem ?? ((a: T, b: T) => a.id - b.id);
  const [juntadas, setJuntadas] = useState<Map<number, T> | null>(null);
  const [temMaisAntigas, setTemMaisAntigas] = useState<boolean | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Conversa atual: resposta de "Carregar anteriores" que chega depois de trocar de conversa é descartada (Codex #362).
  const chaveAtual = useRef(chave);
  useEffect(() => { chaveAtual.current = chave; setJuntadas(null); setTemMaisAntigas(null); setErro(null); setCarregando(false); }, [chave]);

  // Já com páginas anteriores na tela, o que a consulta recente traz também é guardado (a janela recente anda com as novas).
  useEffect(() => {
    if (!recentes || !juntadas) return;
    if (recentes.mensagens.every(m => juntadas.get(m.id) === m)) return;
    setJuntadas(atual => {
      if (!atual) return atual;
      const proximo = new Map(atual);
      for (const m of recentes.mensagens) proximo.set(m.id, m);
      return proximo;
    });
  }, [recentes, juntadas]);

  const mensagens = useMemo(() => {
    if (!juntadas) return recentes?.mensagens ?? [];
    const todas = new Map(juntadas);
    for (const m of recentes?.mensagens ?? []) todas.set(m.id, m);
    return Array.from(todas.values()).sort(ordem);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [juntadas, recentes]);

  const temAnteriores = temMaisAntigas ?? recentes?.temAnteriores ?? false;

  const carregarAnteriores = useCallback(async () => {
    const maisAntiga = mensagens[0];
    if (!maisAntiga || carregando) return;
    const chavePedida = chave;
    setCarregando(true);
    setErro(null);
    try {
      const pagina = await buscarAnteriores(maisAntiga.id);
      if (chaveAtual.current !== chavePedida) return;
      setJuntadas(atual => {
        const proximo = new Map(atual ?? []);
        for (const m of mensagens) proximo.set(m.id, m);
        for (const m of pagina.mensagens) proximo.set(m.id, m);
        return proximo;
      });
      setTemMaisAntigas(pagina.temAnteriores);
    } catch (e) {
      if (chaveAtual.current !== chavePedida) return;
      setErro(e instanceof Error ? e.message : "Não consegui carregar as mensagens anteriores.");
    } finally {
      if (chaveAtual.current === chavePedida) setCarregando(false);
    }
  }, [mensagens, carregando, buscarAnteriores, chave]);

  return { mensagens, temAnteriores, carregarAnteriores, carregando, erro };
}
