# EPIC-033 — Tabela final item a item (revarredura de 04/12/2026)

Fontes: revarredura das cinco frentes (segurança, datas, contrato tela–servidor–banco, teste em tela por perfil, produção),
feita depois das S-1 a S-6b. Nenhum dado pessoal nesta tabela.

Legenda: **Corrigido** (publicado na `main`, com teste) · **Dono** (depende de decisão ou ação do dono) ·
**Não reproduzido** (com o motivo) · **Aberto** (registrado, fora do que foi autorizado).

## 1. Segurança (Pacote A)
| Item | Achado | Situação | Onde / motivo |
|---|---|---|---|
| A1 | XSS armazenado no histórico de e-mails | Corrigido (S-1) | escape em todos os modelos + iframe `sandbox` |
| A2 | Colaborador lia e-mails com link de definir senha | Corrigido (S-1) · **Dono**: registros antigos | só admin; token oculto ao gravar e ao ler. Os e-mails antigos ainda têm o token no banco (já expirados em 7 dias); mascarar no banco = alterar dado |
| A3 | Login sem limite; hash fraco | Corrigido (S-1) | scrypt, regravado no próximo login; limite por e-mail/IP |
| A4 | `auth.me` devolvia hash e token | Corrigido (S-1) | |
| A5 | Empreiteiro via investidores e outros empreiteiros | Corrigido (S-5) | |
| A6 | Imóvel não publicado aberto ao público | Corrigido (S-5) | |
| A7 | Formulários públicos sem freio / `userId` arbitrário | Corrigido (S-5, S-7a) | 5 por IP/hora, `userId` ignorado, tamanho máximo dos campos |
| A7 | Termo de consentimento só no navegador | Corrigido (S-5, S-5b) | exigido no servidor (tRPC e REST) e ligado para quem já tem senha |
| A8 | `JWT_SECRET` com valor fixo | Corrigido (S-5) · **Dono**: conferir na Vercel | sem a variável a produção não sobe |
| A8 | `setup-admin` sem tempo constante | Corrigido (S-5) | |
| A9 | Webhook da Meta, cron MCMV, mensagens de erro, criar obra, corretores, painel | Corrigido (S-5, S-7a) | inclui o cron `lead-card-due` com conferência de tempo constante |
| A9 | Cabeçalhos de segurança (CSP) | Corrigido em parte · **Dono** | clickjacking fechado; a política de scripts está só "em observação", sem coletor de relatórios |
| SEG-18 | Dolores confia na Evolution | **Dono** (arquitetura) | rotação do segredo / segundo fator para ação séria |
| SEG-19 | Chave do proxy de mapas no navegador | **Dono** | conferir no painel do provedor se a chave tem restrição de domínio |
| N2 (novo) | Logs com o objeto de erro cru | Corrigido (S-7a) | 22 logs por `erroParaLog` |
| N4 (novo) | Compra de bilhete/UTEF por qualquer papel | Corrigido (S-7a) | só cliente |
| N6 (novo) | Limitadores "falham abertos" | Aberto (decisão de projeto) | "o limite nunca derruba o login"; risco conhecido |
| N7 (novo) | Módulo de e-mail legado loga destinatário | **Dono** | código morto, sai na limpeza (item D) |

## 2. Datas e horas (Pacote B)
| Item | Achado | Situação | Onde / motivo |
|---|---|---|---|
| B1–B7 | Tarefas, obra, BPO, contabilidade, laudo, campos "hoje", foto PDF × Excel | Corrigido (S-3) | conversor único de Imperatriz (`shared/datas.ts`) |
| Suspeitos S1–S3 | início de mês/ano, extrato, PLS | Corrigido (S-3) | |
| NOVO-1 | Relatórios: dia final escolhido | Corrigido (S-7a) | |
| NOVO-2 | Medições: data prevista um dia antes | Corrigido (S-7a) | |
| NOVO-3 | Portal: previsão da obra com hora/fuso | Corrigido (S-7a) | |
| NOVO-4 a 6, N-4, N-6 | filtro de obras, "excluído em", vencimento Asaas em UTC, erro no clique da tarefa | Corrigido (S-7c) | |
| N-7 | data com segundos e sem fuso recusada | Aberto (pendência registrada) | nenhuma tela envia esse formato |
| NOVO-7 | nomes de arquivo CSV e funções sem exibição | Aberto (informativo) | sem efeito visível |
| DH-S4 | cron MCMV às 05h | **Dono** | horário a escolher |
| DH-S5 / S6 | follow-up e AdminFinanceiro | Não reproduzido | código morto / página sem rota |
| N-2 e dados antigos | datas e horas já gravadas erradas | **Dono** | corrigir = alterar dado |

## 3. Telas que perdem informação e contrato tela–servidor–banco (Pacote C)
| Item | Achado | Situação | Onde / motivo |
|---|---|---|---|
| C1 | Medições: tabela ausente | Corrigido (S-2) | migração 0178 |
| C2–C4 | Chats e Central WhatsApp cortavam mensagens | Corrigido (S-4) | páginas + "Carregar anteriores" |
| C5 | FGTS e Interesse | Corrigido (S-4) | colunas de verdade |
| C6 | Apagar campo não apagava | Corrigido (S-4, S-7a) | inclui avaliação |
| C6 | UF da incorporação | Mantido (decisão do dono) | tela avisa |
| C7–C9 | Simulador, lead inexistente, autor fixo, SLA editável, BPO, financeiro, regularização, jurídico, avisos | Corrigido (S-4) | |
| C8 | Tipo de projeto | Mantido (decisão do dono) | vem do CRM |
| N2 (novo) | Medições: "45.000,00" virava R$ 45,00 ao colar | Corrigido (S-7a) | |
| NOVO-2 tela | Chat abria na mensagem mais antiga | Corrigido (S-7b) | |
| NOVO-3 a 6 tela | 403 antes do termo, ficha do lead sem BPO, obra alheia demora, segundos na agenda | Corrigido (S-7c) | |
| NOVO-1 tela | Máscara de dinheiro: ponto digitado tecla a tecla vira vírgula | **Dono** | regra combinada em 27/10 (`shared/numero-mascara.ts`); mudar exige decisão |
| CT-S1 | Salvar Financiamento desfaz corretor que mudou de papel | **Dono** (suspeito) | precisa de regra de negócio |
| CT-S2 | Perfil sem e-mail / troca de e-mail sem verificação | **Dono** (suspeito) | idem |
| CT-S3 | Editar template padrão do WhatsApp cria cópia | **Dono** | comportamento a escolher |
| CT-S4 | Procedimentos sem uso | **Dono** | remover = limpeza de código |
| N4 (O4/O5) | Medições: regras de valor e situação | **Dono** | conhecido desde a S-2 |

## 4. Migrações e schema (Pacote D) e produção (Pacote E)
| Item | Achado | Situação | Onde / motivo |
|---|---|---|---|
| D1 / E2 | Banco recriável só com o repositório; controle de migrações | Corrigido (S-6) | 171 migrações num banco vazio, conferência OK |
| E1 | Classificação da Dolores (HTTP 400) | Corrigido (S-2, S-6a) | a fila anda nos crons; os erros que sobram são arquivos que a Evolution não guarda mais |
| E3 | Maquete presa em leitura | Corrigido (S-6b) · **Dono**: maquetes 14 e 15 | |
| E4 | Motivo da falha da campanha YCloud | Corrigido (S-6b) · **Dono**: saldo | |
| E5 | Responsável da tarefa por id | Corrigido (S-6b) · **Dono**: tarefas 2, 3 e 14 | |
| PRD-07 | "Dolores desconectada" | Não reproduzido | avisos de quedas reais já resolvidas |
| PRD-09 | Documentos 7 e 9 de lead apagado | **Dono** | apagar = alterar dado |
| PRD-11 | Tabelas/colunas só no banco | Aberto (informativo) | remover = decisão do dono |
| Código morto | `AdminFinanceiro.tsx`, `_core/email.ts`, sorteios/UTEF legados | **Dono** | remover só com autorização |
