# Varredura completa do Prospecta — relatório para autorização (04/12/2026)

Somente leitura: nenhum arquivo do sistema, banco ou mensagem foi alterado. Base: `main` em c3548f62.
Frentes concluídas: segurança e permissões (04), datas e horários (02), contrato tela–servidor–banco (03), teste em tela local com dados fictícios (06).
Frentes pendentes: testes automáticos/build (01 — parou no limite de uso) e erros/dados de produção (05 — em andamento, só leitura).

Achados repetidos entre frentes foram agrupados. Os detalhes (arquivo:linha, como reproduzir) estão nos relatórios 02, 03, 04 e 06 nesta pasta.

## Pacote A — Segurança (prioridade máxima)
| # | Grav. | O que acontece | Onde | Refs |
|---|---|---|---|---|
| A1 | Crítica | Visitante sem login injeta código pelo formulário público de orçamento; roda na sessão do admin ao abrir Admin › E-mails | server/_core/email-smtp.ts:147; AdminEmails.tsx:216 | SEG-01 |
| A2 | Alta | Qualquer colaborador lê os e-mails enviados, inclusive o link "definir senha" (7 dias) → toma a conta de convidado/admin. Confirmado em tela | server/routers.ts:1263-1290; App.tsx:223 | SEG-02, TELA-01 |
| A3 | Alta | Login sem limite de tentativas; senha guardada com um HMAC simples | api/index.ts:79-106; auth-utils.ts | SEG-03 |
| A4 | Média | `auth.me` manda ao navegador o hash da senha e o token de primeiro acesso | routers.ts:241 | SEG-04 |
| A5 | Média | Empreiteiro recebe CPF/CNPJ, telefone e e-mail de todos os investidores e e-mails de outros empreiteiros | obra-financeiro-router.ts:271/312 | SEG-06 |
| A6 | Média | Imóveis não publicados (endereço de obra de cliente) legíveis sem login | imoveis.getById/getBySlug | SEG-05 |
| A7 | Média | Formulários públicos sem freio enviam e-mail pelo SMTP da empresa; termo de consentimento só exigido no link de senha | — | SEG-07, SEG-08 |
| A8 | Conferir | Padrões perigosos se faltar variável na Vercel (JWT_SECRET padrão; setup-admin) | — | SEG-09, SEG-10 |
| A9 | Baixa | Webhook da Meta/cron MCMV sem segredo, erros de banco no /api/health, sem CSP, qualquer logado cria obra, colaborador vê painel gerencial/WhatsApp dos corretores | — | SEG-11 a SEG-17 |

Conferido sem furo: classificar/aceitar grupo só admin; cadastro de corretores só admin; corretor restrito; comando da Dolores só do número do dono; webhooks Asaas/Pluggy/Evolution/YCloud e crons da Dolores protegidos; cookie seguro.

## Pacote B — Datas e horas erradas (uma correção central resolve a maioria)
| # | Grav. | O que acontece | Refs |
|---|---|---|---|
| B1 | Alta | Tarefas: card sem hora; edição abre 3 h adiantada; salvar grava 3 h a menos (confirmado em tela) | DH-01, CT-01, TELA-02/03 |
| B2 | Alta | Editar obra e salvar → início/término passam a aparecer 1 dia antes | DH-02, CT-04 |
| B3 | Alta | BPO: vencimento e "pago em" aparecem 1 dia antes na lista (confirmado em tela); lançamento conta como vencido no próprio dia; das 21h à meia-noite tudo que vence hoje aparece vencido | DH-03/04/06, CT-02, TELA-04 |
| B4 | Alta | Laudo de avaliação entregue ao cliente sai com vistoria e prazo 1 dia antes | DH-08, CT-03 |
| B5 | Média | Contabilidade: obrigação tributária "vence" na véspera | DH-05 |
| B6 | Média | Dolores cobra avaliador no próprio dia do prazo dizendo "atrasado desde ontem" (sai mensagem) | DH-07 |
| B7 | Baixa | Depois das 21h campos "hoje" vêm com amanhã; foto após 21h com dia seguinte no PDF | DH-09/11, CT-17, TELA-06 |

## Pacote C — Telas que perdem ou escondem informação
| # | Grav. | O que acontece | Refs |
|---|---|---|---|
| C1 | Alta (conferir produção) | "Registrar Medição" dá erro 500 — nenhuma migração atual cria `obra_medicoes` | TELA-05 |
| C2 | Alta | Chat do portal do cliente/lead: passadas 100 mensagens, as novas não aparecem | CT-05 |
| C3 | Média-Alta | Chat do Jurídico: mesmo defeito com 500 mensagens no total | CT-06 |
| C4 | Média | Central WhatsApp: conversas antigas somem e histórico cortado (limites 2.000/3.000 na conexão inteira) | CT-07 |
| C5 | Média | Detalhe do lead: FGTS sempre "Não" e Interesse sempre "Financiamento" (colunas não existem; edição descarta) | CT-08 |
| C6 | Média | Apagar um campo e salvar não apaga (lead, imóvel, obra, avaliação, incorporação) | CT-10, DH-10 |
| C7 | Média | Botão "Solicitar Orçamento Grátis" do simulador abre página 404 | CT-09 |
| C8 | Média | Lead excluído fica em "Carregando..." para sempre; tipo de projeto da Nova Obra some na edição; linha do tempo do lead com autor fixo "vinicius" | TELA-07/08/09 |
| C9 | Baixa | Funções sem botão (editar movimento da obra, situação do cliente BPO, marcar lido no Jurídico, corrigir vínculo/SLA da tarefa); envio do chat sem aviso de erro; detalhes visuais | CT-11 a CT-16, TELA baixos |

## Pacote D — Base técnica
| # | Grav. | O que acontece | Refs |
|---|---|---|---|
| D1 | Média | 8 migrações falham num banco limpo e o índice lista só 61 de 162 arquivos: não dá para recriar o banco só com o repositório | TELA-14 |
| D2 | — | `tsc` sem erros; nenhum procedimento chamado pela tela falta no servidor | CT (base) |

## Para você autorizar
Responda com os pacotes/itens (ex.: "A1, A2, A3 e pacote B"). Sugestão de ordem: **A1–A4 → B → C1–C5 → restante de A → C6–C9 → D**.
