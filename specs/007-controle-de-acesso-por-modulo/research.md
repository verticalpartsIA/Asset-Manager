# Pesquisa técnica — Spec 007 (Controle de Acesso por Módulo)

Levantamento feito em 2026-12-05 no código da `main` e no banco de produção (somente leitura). Cada achado aponta a decisão do `plan.md` que ele sustenta.

## R1. Como o papel é definido hoje
- **Cliente:** `levelToRole(level)` em `public/vp-integration.js` (linha ~171) converte o texto do nível do perfil do portal (`public.profiles.level`) em `admin`, `tecnico` ou `user`. Regras: contém "admin" → admin; contém "tecn"/"técn"/"suporte" → tecnico; senão user.
- **Servidor:** `asset_manager.is_staff()` usa a mesma regex `(admin|t[eé]cnic|suporte)` sobre `public.profiles.level`, e `asset_manager.is_admin()` identifica administradores. As duas são `SECURITY DEFINER` com `search_path = ''`.
- O Asset Manager e o portal compartilham o mesmo banco; portanto o perfil-base **já é lido do portal** no servidor. A decisão 2 da clarificação (Técnico vem do portal) não exige mudança nesse mecanismo: quando o portal passar a marcar alguém com nível "Técnico", `is_staff()` e `levelToRole` já o reconhecem.
- Em produção hoje: 5 níveis Administrador, 6 Líder, 38 Colaborador, nenhum Técnico. Líder e Colaborador resultam em `user`.
- → Sustenta D1 (perfil-base reaproveita `is_staff`/`is_admin`) e D6 (nenhuma mudança no portal dentro deste repositório).

## R2. O portal e o módulo `asset-manager`
- `public.modules` tem o módulo `asset-manager` ativo. `public.module_permissions` guarda exceções por pessoa (32 linhas para este módulo, todas bloqueios, nenhuma liberação) e `public.role_permissions` guarda regras por departamento e nível (nenhuma para o Asset Manager).
- `public.catalog_modules` (system_slug, module_key, label, group_label, sort_order) cataloga submódulos de outros sistemas, mas é por módulo, sem ação.
- → O portal decide a **entrada** no sistema; não guarda ações. Confirma a decisão 1 (ações no Asset Manager) e justifica não tocar nas tabelas do portal (compartilhadas com outros sistemas).

## R3. Onde o acesso é imposto hoje (RLS)
- Tabelas do schema `asset_manager` com políticas `am_write_staff` / `am_update_staff` / `am_delete_staff` (escrita só para staff) e leitura `am_read_all_authenticated` ou "staff ou titular": `assets`, `allocations`, `employees`, `asset_types`, `asset_sequences`, `stock_items`, `stock_usage`, `checklists`, `checklist_items`, `checklist_signatures`, `departments`, `job_roles`, `knowledge_articles`, `email_queue`, `system_logs`, `tickets`, `ticket_*`.
- Tabelas com políticas próprias por perfil: `termos`, `termo_assinaturas`, `asset_history_entries` (spec 006), `notificacoes`, `support_tickets`, `support_ticket_comments`, `support_articles`, `support_tickets_trash`.
- `app_state` (legado JSONB): escrita liberada a staff ou a uma lista fixa de coleções (`tickets`, `comments`, `notifications`, `checklists`, `systemLog`...); coleções ainda não promovidas continuam aqui (por exemplo estoque em `supplies`).
- → A imposição por ação exige **acrescentar uma condição `asset_manager.pode('<acao>')`** nessas políticas, módulo a módulo, sem trocar o que já existe (D4).

## R4. O Log do Sistema não serve como auditoria
- `addLog()` em `public/index.html` grava em `localStorage` (`am_system_log`), com no máximo 100 entradas, e é sincronizado como coleção `systemLog` do `app_state`, editável por qualquer autenticado.
- O FR10 pede "quem alterou, para quem, antes/depois". Um log que qualquer usuário pode gravar e que perde as entradas antigas não prova isso.
- → D3: tabela de auditoria própria, somente inserção, escrita só pela função de alteração de acessos (servidor); o Log do Sistema da tela continua recebendo uma linha de resumo por conveniência, lendo da tabela quando possível.

## R5. Menu e telas no cliente
- Menu: itens `nav-*` em `public/index.html` (linhas ~901–913), mostrados/ocultos por `isAdmin`/`isTecnico`/`isUser` (linhas ~2558–2585). `showPage()` bloqueia páginas para `user` por lista fixa (linha ~2648). Botões de edição por perfil em `aplicarRestricoesEdicaoPorPerfil()` e verificações `currentUser.role === ...` espalhadas (cerca de 30 pontos).
- → D5: um módulo de domínio puro (`public/js/domain/permissoes.js`) decide "pode?" a partir do conjunto efetivo; o `index.html` apenas consulta `temAcao('ativos.editar')`. Trocar as 30 verificações por papel é feito de forma incremental, começando pelo menu e `showPage`.

## R6. Limites do que o servidor consegue impor
- Ações que acontecem **só no navegador** sobre dados que a pessoa já pode ler (Relatórios → Exportar, Ativos → Gerar etiqueta/QR, Termos → baixar PDF) não passam por uma escrita no banco; o servidor não as vê.
- → Honestidade com o FR09: "Visualizar" de cada módulo é imposto no servidor (leitura); ações de escrita são impostas no servidor; **Exportar** e **Gerar etiqueta/QR** são impostas na tela e documentadas como tal. Quem tem "Visualizar" já tem acesso aos mesmos dados.

## R7. Regras da Constituição aplicáveis
- §3: RLS sempre ativo; regras de negócio em `public/js/domain/` (puras, testadas); migração nova para toda mudança de schema; `service_role` fora do frontend; sem bundler.
- §4: toda funcionalidade declara perfis (feito na spec).
- §5: regra nova em `domain/` exige teste em `tests/domain/`.
- §2: módulo novo em `public/js/domain/` é carregado no `index.html` com `?v=` (teste `tests/ui/cache-bust.test.mjs`).
- Migrações já aplicadas não são editadas: `is_staff`/`is_admin` ficam como estão.
