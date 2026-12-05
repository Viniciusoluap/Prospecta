# HANDOFF — 05/12/2026 — Pendências da auditoria (EPIC-034)

Epic: `docs/stories/epics/epic-034-pendencias-auditoria/EPIC.md` · Regra: CLAUDE.md (EPIC-034).
Branch de trabalho: `claude/lucid-hawking-yja7ww`.

## Concluído

### D-1 — dados na produção (Neon), cada alteração com backup
| Item | O que foi feito | Backup |
|---|---|---|
| 1 | Tarefas 2, 3 e 14 atribuídas ao dono (id 1). | — |
| 2 | Maquete 14 zerada para ler do zero: status `em_leitura`, só o passo de inventário pendente. Não havia lote na Anthropic nem passo em curso. O modelo já estava vazio, então não houve revisão para guardar. | `maquetes_3d_backup_epic034_item2_20261205` |
| 3 | Maquete 15 autorizada: `liberada`, liberado_por = dono. | `maquetes_3d_backup_epic034_item3_20261205` |
| 4 | 26 e-mails antigos com o link de definir senha foram mascarados (`/definir-senha/[oculto]`). 0 continuam expostos. | `email_logs_backup_epic034_item4_20261205` (só metadados e md5, sem o link) |
| 5a | Tarefas: 1 pendente era ambígua e não foi corrigida. | — |
| 5b | "Pago em" noturno: 0 linhas a corrigir. | — |
| 5c | 62 movimentos de obra e 4 recebimentos de regularização voltaram um dia (lançamentos noturnos gravados com o dia UTC). | `obra_movimentos_backup_epic034_item5c_20261205`, `regularizacao_recebimentos_backup_epic034_item5c_20261205` |
| 13 | Documentos 7 e 9 de lead inexistente foram apagados. Os arquivos no Drive continuam. | `lead_documents_backup_epic034_item13_20261205` |

**Atenção, maquetes 14 e 15:** a leitura só avança com a tela da maquete aberta (não há cron).
- Maquete 14: abrir e tocar em "Continuar leitura".
- Maquete 15: abrir e tocar em "Gerar maquete (ler o projeto)".

### C-1 — código (PR #373, mesclado, `9ca4a05a`)
- **Item 6:** máscara de dinheiro, o "." separa o milhar.
- **Item 8:** perfil sem e-mail. A troca do e-mail de login só vale depois de confirmar pelo e-mail novo, com:
  - teto por conta e por destinatário;
  - link preso à versão da sessão;
  - link nunca gravado no histórico.
- **Item 10:** editar o template padrão do WhatsApp edita o próprio padrão.
- **Item 12:** MCMV às 08h (`0 11 * * *`).
- **Migrações aditivas aplicadas e registradas no Neon:**
  - `0183_troca_email_pendente`;
  - `0184_troca_email_sessao`.
- A migração `0182_dolores_edicoes` (frente da Dolores) já tinha a tabela no banco, mas **não está registrada** em
  `prospecta_migracoes`. Registrar quando aquela frente for fechada.
- **QA:**
  - portão 1 FAIL (I-1, I-2), corrigido; portão 2 PASS;
  - revisão automática: 3 achados (1 de segurança), todos corrigidos; a nova revisão não teve achados.

### C-2 — segurança
- **Item 14:** a CSP completa passa a valer de verdade (sem `unsafe-inline`/`unsafe-eval` nos scripts, conexões só
  para a lista conhecida, Pluggy liberado). zod sem JIT.
  - Navegador automático: 0 bloqueios indevidos nas páginas públicas e nas telas internas com login simulado.
  - Portão de QA: PASS.
  - Story: `C-2-seguranca.md`, que tem também a lista de 12 conferências com login real e o plano de reversão.
- **Item 15 (chave do mapa):** a chave `VITE_FRONTEND_FORGE_API_KEY` NÃO está no pacote de produção. Nenhuma tela
  usa o componente que a lia, porque os mapas reais (MapLibre/Esri/OSM e o Google embutido) não usam chave. Não é
  preciso trocar nem restringir nada. O código sem uso fica (decisão 11b).

## Achado lateral (decisão do dono)
- `BUILT_IN_FORGE_API_URL/KEY` não existem na Vercel. Com isso, falham o envio de foto de perfil ("Meu perfil") e o
  de imagem de produto.
- Hoje nenhuma foto de perfil nem imagem de produto está gravada, então ninguém usou essas funções.
- Proposta: gravar essas imagens no Google Drive, que já está configurado (sem custo).

## Pendências
- **Y-1 (item 9):** refazer a campanha YCloud quando o saldo voltar (ação do dono: recarregar).
- **Item 16:** proposta de segundo fator para ação séria da Dolores. Avisar o dono ao fim.
- **Item 17:** três testes da Dolores desatualizados (`inv/testes-dolores.md`: mês fixo em novembro e lista sem a
  ação `trocar_telefone_cliente`). Não há defeito em produção. Avisar o dono antes de corrigir.
- **C-1, menores registrados na story:**
  - openId antigo;
  - reautenticação;
  - perfil não salvo quando o teto bloqueia;
  - índice único de e-mail (depende de limpar duplicatas).

## Testes
- **(a) Automáticos:**
  - C-1: `e34-c1` 27/27, `numero-mascara` 36/36, `numero-input` 19/19, `schema-migracoes` 13/13,
    `correcoes-e3-r2` 25/25.
  - C-2: `auditoria-seguranca-s5` 30/30.
  - `tsc` OK.
- **(b) Manuais:**
  - Navegador automático com a CSP aplicada (C-2).
  - Conferência no banco antes e depois de cada item do D-1.
- **(c) Pendentes na produção:**
  - As 12 telas da lista do C-2 com login real (mapa, PDF, Pluggy, Central, imóvel).
  - Trocar o e-mail pelo perfil.

## Próximo passo exato
1. Publicar o C-2: PR, revisão automática, merge e Vercel; depois conferir os cabeçalhos e os erros na produção.
2. Avisar o dono sobre os itens 16, 17 e o achado lateral.
