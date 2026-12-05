# Inventário de leituras e escritas por perfil (T001)

Levantado em 2026-12-05 no banco de produção (políticas RLS e contagem de linhas, somente leitura) e no código (`public/vp-integration.js`, `public/index.html`, `public/assinar.html`). Serve de base para os padrões `padrao_tecnico` e `padrao_usuario` do catálogo (FR12: ninguém perde acesso).

## 1. O que o aplicativo realmente usa
**Tabelas tipadas em uso** (coleções "promovidas"): `assets`, `allocations`, `employees`, `asset_history_entries`, `notificacoes` (+ `notificacao_leituras`), `termos` (+ `termo_assinaturas`), `support_tickets`, `support_ticket_comments`, `support_articles`, `support_tickets_trash`. Leituras diretas: `asset_types`, `departments`, `job_roles`, `profiles` (portal).
**Tudo o mais fica no `app_state` (JSONB)**: estoque (`supplies`), checklists, Log do Sistema (`systemLog`), fila de e-mail, ordem do painel etc.

**Tabelas legadas vazias e sem uso pelo aplicativo** (0 linhas em produção): `stock_items`, `stock_usage`, `checklists`, `checklist_items`, `checklist_signatures`, `tickets`, `ticket_messages`, `ticket_attachments`, `system_logs`, `knowledge_articles`, `email_queue`, `asset_history`, `asset_history_photos`.
**Consequência para a Fase 6:** impor permissão nessas tabelas vazias não protege nada. Para Estoque, Checklists e Log, **a imposição real precisa ser feita por coleção no `app_state`** (e nas tabelas em uso), não nas tabelas legadas.

## 2. Acesso atual no servidor, por perfil
Legenda: A = Administrador, T = Técnico (staff), U = Usuário (Colaborador e Líder).

| Dado | Leitura | Escrita |
|---|---|---|
| `assets` | A, T: tudo; U: só ativos da própria alocação vigente | A, T |
| `allocations` | A, T; U: só as próprias vigentes | A, T |
| `employees`, `departments`, `job_roles`, `asset_types`, `asset_sequences` | qualquer autenticado | A, T |
| `termos` | A: tudo (inclui excluídos); T: não excluídos; U: só os próprios não excluídos | **só A** (spec 006) |
| `asset_history_entries` | A: tudo; T: não excluídos; U: do ativo que tem alocado | inserir: A, T; editar/excluir: **só A** (spec 006) |
| `termo_assinaturas` | A, T | A, T (+ RPCs públicas do link) |
| `notificacoes` | por público (`todos`, `equipe`, `usuario`) | A, T; U só `todos`/checklist e as dele |
| `support_tickets` | A, T; U: os próprios (e os que `sees_requester` permite) | inserir: A, T, U (os próprios); editar/excluir: A, T |
| `support_ticket_comments` | A, T; U: não internos de chamados visíveis | inserir: A, T, U (próprios, não internos); editar/excluir: A, T |
| `support_articles` | qualquer autenticado | A, T |
| `support_tickets_trash` | A, T | A, T |
| `app_state` (leitura) | A tudo; T: tudo menos `termos`/`assetHistory`/`notifications`; U: o mesmo que T **menos** `tickets`, `ticketsTrash`, `comments`, `articles` | — |
| `app_state` (escrita) | — | A tudo; T: tudo menos `termos`/`assetHistory`/`notifications`; U: só `notifDedup`, `checklists`, `systemLog`, `emailQueue`, `dashboardOrder` |

## 3. O que o cliente mostra (diferente do servidor)
- U: o menu esconde Dashboard, Relatórios, Estoque, Colaboradores, Alocações, Histórico, Configurações e Log; mostra Ativos (só os próprios), Meus dispositivos, Suporte, Checklists e Meus termos.
- T: menu completo, menos Configurações e Log; em Termos não cria nem edita (spec 006).
- A: tudo.
- Estoque, Colaboradores e outras telas escondidas do U **continuam legíveis a qualquer autenticado no servidor** (`employees`, `asset_types` etc.), e o aplicativo precisa dessas leituras para funcionar para o U (por exemplo, nomes de colaboradores e tipos de ativo na tela de Ativos). Por isso **não se deve exigir `pode(...visualizar)` nas tabelas de referência** na Fase 6.

## 4. Padrões do catálogo (resultado do inventário)
O catálogo tem 25 ações. Padrão por perfil (✓ = tem por padrão):

| Módulo.ação | Técnico | Usuário |
|---|---|---|
| dashboard.visualizar | ✓ | — |
| relatorios.visualizar, relatorios.exportar | ✓ ✓ | — — |
| ativos.visualizar | ✓ | ✓ (só os próprios, já imposto pela RLS) |
| ativos.cadastrar, editar, alterar_status, descartar, etiqueta | ✓ ✓ ✓ ✓ ✓ | — |
| estoque.visualizar, estoque.editar | ✓ ✓ | — — |
| colaboradores.visualizar | ✓ | — |
| alocacoes.visualizar, criar, encerrar | ✓ ✓ ✓ | — |
| termos.visualizar | ✓ | ✓ (Meus termos) |
| termos.gerar | — (spec 006: só Administrador) | — |
| termos.assinar_baixar | ✓ (PDF) | ✓ (PDF dos próprios) |
| suporte.visualizar | ✓ | ✓ (abrir e ver os próprios chamados) |
| suporte.atender | ✓ | — |
| historico.visualizar | ✓ | — |
| checklists.visualizar | ✓ | ✓ |
| checklists.criar | ✓ | — |
| checklists.executar | ✓ | ✓ (ciência) |
| log.visualizar | — | — |

Configurações e Controle de Acesso não entram no catálogo: são sempre só do Administrador (`is_admin()`).

## 5. Regras para a Fase 6 decorrentes do inventário
1. Impor `pode()` apenas em tabelas em uso e em coleções do `app_state`; não nas legadas vazias.
2. Não exigir `pode()` na leitura de tabelas de referência (`employees`, `departments`, `job_roles`, `asset_types`, `asset_sequences`, `support_articles`).
3. Para Estoque, Checklists e Log, criar a imposição por coleção do `app_state` (política que consulta `pode()` conforme a coleção).
4. Cada migração por módulo precisa de teste de que o Usuário continua lendo e sincronizando como na tabela da seção 2.
