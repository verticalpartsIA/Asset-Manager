# Tarefas — Spec 006: Proteção por perfil de termos, histórico e notificações

Base: `spec.md`, `research.md`, `data-model.md`, `plan.md`, `analysis.md`.
Revisada em 2026-11-29 com as correções da análise (A1 a A4, M1 a M5).

Decisões confirmadas: (1) o histórico bloqueia a exclusão do registro da
alocação vigente; (2) CPF/telefone antigos inválidos são listados para o
Administrador corrigir, e termos assinados ficam só sinalizados; (3) cota do
Storage verificada pelo usuário; (4) só `estoque` é notificação de equipe, os
demais tipos continuam visíveis a todos; (5) só termo em rascunho é editável.

**Regras de execução**
- **Nenhuma migration é aplicada no banco** antes da Fase 5 e sem autorização
  explícita do usuário em cada aplicação (T032 e T036). Nas fases 1 a 4 elas
  só são escritas e revisadas no repositório.
- Toda tarefa que mexe em `public/js/domain/` termina com `npm test` verde
  (Constituição §5).
- Estimativas são do executor e incluem teste.

---

## Fase 1 — Dados (escrever, não aplicar)

- [x] **T001** Migration M1: `is_admin()`, `cpf_valido(text)`, `telefone_br_valido(text)`.
  - Arquivo: `supabase/migrations/20261129200507_asset_manager_is_admin_e_validacoes.sql`
  - Pronto quando: as 3 funções existem com `search_path=''`, `execute` só para `authenticated`, e o cabeçalho traz propósito, ordem e reversão. (~45 min)

- [x] **T002** Migration M2: tabela `termos`, gatilho `termos_protege` (delete físico proibido exceto pela purga; assinado imutável, olhando o status e `termo_assinaturas`, com a única exceção de preencher `colaborador_id` nulo; exclusão lógica com motivo; valida CPF/telefone só se mudou), RLS (admin tudo; técnico lê não excluídos; colaborador lê os próprios não excluídos), visão `termos_dados_invalidos`, cópia idempotente do `app_state` sem apagar a origem, com vínculo automático do colaborador por e-mail quando o identificador não é UUID.
  - Arquivo: `supabase/migrations/20261129202627_asset_manager_termos_tabela.sql`
  - Depende de: T001
  - Pronto quando: cobre FR01-FR04, FR08, FR09 e FR12; `retain_until = deleted_at + 5 anos`; reversão documentada. (~2,5 h)

- [x] **T003** Migration M3: tabela `asset_history_entries` (sem FK para o ativo), gatilho `historico_protege` (só admin altera; só campos permitidos; empilha versão em `versions`; exclusão lógica com motivo; **bloqueia excluir registro de alocação vigente** e registro ligado a termo assinado; delete físico só pela purga), RLS (staff lê tudo; usuário lê o histórico dos dispositivos que detém), cópia idempotente de `assetHistory`.
  - Arquivo: `supabase/migrations/20261129213348_asset_manager_historico_tabela.sql`
  - Depende de: T001
  - Pronto quando: cobre FR05, FR11 (estrutura), FR12 e a decisão 1; reversão documentada. (~2,5 h)

- [x] **T004** Migration M4: `notificacoes` (audiência `equipe`/`todos`/`usuario`) e `notificacao_leituras` (por usuário), RLS conforme `data-model.md` (INSERT liberado a qualquer autenticado para `audience='todos'` e `tipo='checklist'`), cópia idempotente de `notifications` (`estoque` → `equipe`; demais → `todos`; todas migram como não lidas).
  - Arquivo: `supabase/migrations/20261129215023_asset_manager_notificacoes_tabelas.sql`
  - Depende de: T001
  - Pronto quando: usuário comum não lê `audience='equipe'`, ainda lê `audience='todos'`, e o colaborador consegue gerar a notificação de ciência de checklist; leituras só do próprio usuário (FR06, FR07). (~1,5 h)

- [x] **T005** Migration M5: bucket privado `am-anexos` e políticas de `storage.objects` (leitura staff ou dono do termo; escrita staff; alterar/apagar só admin e nunca sob termo assinado). Limite de tamanho por arquivo e tipos MIME conforme a cota verificada pelo usuário (**preciso do valor do limite por arquivo**).
  - Arquivo: `supabase/migrations/20261130000239_asset_manager_storage_anexos.sql`
  - Depende de: T001, T002
  - Pronto quando: cobre FR10; o limite de tamanho do arquivo está explícito no cabeçalho. (~1,5 h)

- [x] **T006** Migration M6: `purgar_excluidos()` (liga a variável local `asset_manager.purga` antes de deletar, para passar pelos gatilhos) e agendamento por `pg_cron` apenas se a extensão existir; nunca apaga termo assinado.
  - Arquivo: `supabase/migrations/20261130003739_asset_manager_retencao_purga.sql`
  - Depende de: T002, T003
  - Pronto quando: a função só atinge `retain_until < now()` de registros excluídos logicamente e consegue de fato deletar (o gatilho a deixa passar). (~1,5 h)

- [x] **T007** Migration M7: tira `notifications` da escrita aberta do `app_state` e restringe a leitura de `termos`, `assetHistory` e `notifications` a `is_admin()` (backup). **Escrita agora, aplicação só em T036.**
  - Arquivo: `supabase/migrations/20261202194405_asset_manager_app_state_fecha_colecoes.sql`
  - Depende de: T002, T003, T004
  - Pronto quando: o cabeçalho diz em letras claras "aplicar por último, depois de T035 e T034"; reversão recria as políticas de `20261129170000`. (~1 h)

- [x] **T008** Runbook de aplicação e reversão.
  - Arquivo: `supabase/README.md` (nova seção) e `supabase/tests/spec-006-rls.sql`
  - Depende de: T001-T007
  - Pronto quando: traz contagem antes/depois por coleção, ordem M1→M6 e depois M7, lista dos termos sem vínculo de colaborador, script SQL de RLS por perfil (técnico não edita/exclui; usuário só vê os seus termos e nenhuma notificação de equipe, mas vê as de `todos`; assinado recusa update e exclusão; delete físico recusado; purga consegue deletar vencidos) e script de paridade CPF/telefone. (~2,5 h)

## Fase 2 — Domínio (`public/js/domain/`, funções puras)

- [x] **T009** `termos.js`: `podeEditarTermo` (só Administrador e só rascunho), `camposEditaveisTermo`, `aplicarEdicaoTermo` (devolve o termo novo e o par antes/depois para o Log), `podeExcluirTermo` (assinado → falso; só admin), `validarMotivoExclusao`, `termosVisiveis`, `marcarExcluido`.
  - Arquivo: `public/js/domain/termos.js`
  - Pronto quando: exporta as funções, publica em `window.TermosDomain` e não quebra os testes atuais. (~1,5 h)

- [x] **T010** `historicoEdicao.js` (novo): `podeEditarRegistro`, `camposEditaveis`, `aplicarEdicao` (empilha versão, rejeita campo estrutural), `podeExcluirRegistro` (bloqueia alocação vigente e termo assinado), `materializarAutomaticos(alocacoes, chamados, existentes)` com ids determinísticos.
  - Arquivo: `public/js/domain/historicoEdicao.js`
  - Pronto quando: publica em `window.HistoricoEdicaoDomain`. (~2 h)

- [x] **T011** `notificacoes.js`: `aplicarLeituras`, `marcarLidas`, `limparVisiveis`, `audienciaDe(tipo)` (`estoque` → `equipe`; demais → `todos`).
  - Arquivo: `public/js/domain/notificacoes.js`
  - Pronto quando: mantém as funções da Fase 1 funcionando. (~1 h)

- [x] **T012** `retencao.js` (novo): `calcularRetencao(deletedAt)` (+5 anos, trata 29/02) e `venceu(retainUntil, agora)`.
  - Arquivo: `public/js/domain/retencao.js`
  - Pronto quando: publica em `window.RetencaoDomain`. (~30 min)

## Fase 3 — Testes de domínio (`tests/domain/*.test.mjs`)

- [x] **T013** Testes de `termos.js` novos: edição só em rascunho e só admin (enviado e assinado recusados), antes/depois correto no Log, assinado nunca excluível, só admin exclui, motivo vazio recusado, colaborador vê só os seus e nunca os excluídos, `marcarExcluido` registra autor/data/motivo.
  - Depende de: T009. Pronto quando: `npm test` verde. (~1,5 h)

- [x] **T014** `tests/domain/historicoEdicao.test.mjs`: campo estrutural rejeitado, versão empilhada, exclusão bloqueada (alocação vigente; termo assinado), materialização idempotente.
  - Depende de: T010. Pronto quando: `npm test` verde. (~1,5 h)

- [x] **T015** Testes de `notificacoes.js` novos: leituras por usuário, limpar não afeta outro usuário, usuário comum sem notificação de equipe e com as de `todos`, `audienciaDe`.
  - Depende de: T011. Pronto quando: `npm test` verde. (~45 min)

- [x] **T016** `tests/domain/retencao.test.mjs`: 5 anos, 29/02, vencido e não vencido.
  - Depende de: T012. Pronto quando: `npm test` verde. (~30 min)

- [x] **T017** Casos compartilhados de CPF/telefone: mover a tabela de casos (incluindo os da issue #56) para `tests/fixtures/documentos-casos.json`, usada por `documentos.test.mjs` e referenciada no script SQL do runbook.
  - Depende de: T008. Pronto quando: o mesmo conjunto roda em JS e está replicado no SQL. (~1 h)

## Fase 4 — Interface e integração

- [x] **T018** `PROMOTED.termos` (`termoToDb`, `autoritativa`, `semPlanoB`, `novosComInsert`) com tolerância a tabela ausente.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T002, T009
  - Pronto quando: sem a tabela no banco o app segue local sem alarme. (~1,5 h)

- [x] **T019** `PROMOTED.assetHistory` → `asset_history_entries`.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T003, T010
  - Pronto quando: idem T018. (~1 h)

- [x] **T020** `PROMOTED.notifications` → `notificacoes` + carga e gravação de `notificacao_leituras`.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T004, T011
  - Pronto quando: "lida" e "limpar" gravam só nas leituras do usuário. (~2 h)

- [x] **T021** Proteção no `savePromoted`: para `termos` e `assetHistory`, itens removidos do array **nunca** viram `delete` (exclusão é `update` de `deleted_*`); registra aviso.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T018, T019
  - Pronto quando: simular remoção local não gera DELETE. (~45 min)

- [x] **T022** Termos, **excluir** (somente Administrador, via domínio): modal com motivo obrigatório; ao confirmar, devolver equipamentos (`reverterAlocacoesDoTermo` + `aplicarAtomicamente`), marcar excluído e gravar Log e Histórico. **Se a marcação falhar, desfazer a devolução** (compensação).
  - Arquivo: `public/index.html`
  - Depende de: T009, T018
  - Pronto quando: termo rascunho/enviado excluído devolve os equipamentos; falha na gravação do termo não deixa equipamentos devolvidos sem o termo excluído; termo assinado não mostra o botão. (~4,5 h)

- [x] **T023** Termos, **editar** (somente Administrador, só rascunho): modal de edição com os campos de `camposEditaveisTermo`, validação de CPF/telefone, e Log com antes e depois.
  - Arquivo: `public/index.html`
  - Depende de: T009, T018
  - Pronto quando: rascunho editável grava a mudança e o Log com antes/depois; termo enviado ou assinado não mostra o botão e a edição direta é recusada. (~3 h)

- [x] **T024** Termos: filtro "Excluídos" para o Administrador.
  - Arquivo: `public/index.html`
  - Depende de: T022
  - Pronto quando: excluídos aparecem só ao admin, com motivo, autor e data. (~1 h)

- [x] **T025** "Meus termos" para o Usuário: mostrar a aba, liberar em `showPage` e listar só os termos dele (PDF incluso).
  - Arquivo: `public/index.html`
  - Depende de: T018
  - Pronto quando: colaborador vê só os próprios e o link direto de outro termo é recusado. (~2 h)

- [x] **T026** Histórico: trocar `prompt()` por modal de edição, selo "Editado" (autor/data), lista de versões e exclusão lógica com motivo.
  - Arquivo: `public/index.html`
  - Depende de: T010, T019
  - Pronto quando: só o admin vê os botões; campos estruturais ficam bloqueados; alocação vigente não pode ser excluída. (~4 h)

- [x] **T027** Materializar uma vez os registros automáticos (`AUTO-AL-*`, `AUTO-TK-*`) quando um membro da equipe carregar e parar de gerar os virtuais, com gravação que **ignora duplicados** (duas pessoas ao mesmo tempo não derrubam o lote).
  - Arquivo: `public/index.html`
  - Depende de: T010, T019, T026
  - Pronto quando: rodar duas vezes, ou em dois navegadores, não duplica nem falha. (~2,5 h)

- [x] **T028** Notificações: aplicar as leituras por usuário em contador, painel, "Marcar todas" e "Limpar", e gerar notificações com a audiência certa (`audienciaDe`).
  - Arquivo: `public/index.html`
  - Depende de: T011, T020
  - Pronto quando: um limpar não altera o que o outro usuário vê; colaborador continua gerando a notificação de checklist. (~2 h)

- [x] **T029** Mensagens claras de recusa (erro de permissão do banco → texto amigável) nas ações de termos e histórico.
  - Arquivo: `public/index.html`
  - Depende de: T022, T023, T026
  - Pronto quando: tentativa recusada mostra mensagem e não deixa estado local divergente. (~1 h)

- [x] **T030** Carregar os novos módulos de domínio (`historicoEdicao.js`, `retencao.js`) com `<script type="module">` versionado.
  - Arquivo: `public/index.html`
  - Depende de: T010, T012
  - Pronto quando: `window.HistoricoEdicaoDomain` e `window.RetencaoDomain` existem no navegador. (~15 min)

- [x] **T031** Tela do Administrador para corrigir CPF/telefone inválidos (lista de `termos_dados_invalidos`; assinados só sinalizados) e **vincular o colaborador** aos termos sem vínculo.
  - Arquivo: `public/index.html`
  - Depende de: T002, T018, T023
  - Pronto quando: corrigir um termo não assinado passa pela validação; assinado aparece como "não editável"; vincular colaborador a um termo legado faz o termo aparecer para o dono. (~2,5 h)

## Fase 5 — Aplicação e validação

- [x] **T032** Aplicar M1→M6 em produção (**M1 a M6 aplicadas em 2026-11-29/30 (20261129200507, 20261129202627, 20261129213348, 20261129215023, 20261130000239, 20261130003739); falta só a M7, que é a T036**), **uma por vez, com autorização explícita do usuário**, anotando contagens antes e depois de cada cópia de dados.
  - Depende de: T001-T008, T018-T031
  - Pronto quando: contagens batem com o `app_state`, o advisor de segurança do Supabase mostra 0 achados e a lista de termos sem vínculo está registrada. (~1,5 h)

- [x] **T033** Rodar o script de RLS por perfil e a paridade CPF/telefone no banco. **Concluída em 2026-12-02.** Parte 1 (só leitura): paridade 14/14; código normalizado das 6 funções, assinatura das 11 políticas e dos 5 gatilhos idênticos aos do banco de teste local; RLS ligada; `authenticated` sem DELETE em `termos` e `asset_history_entries`. Parte 2 (bloco único com rollback, confirmação destrutiva dada pelo usuário): **`falhas=0 total=45`** em produção, sem resíduo (gerador: `supabase/tests/gen-spec-006-prod-rollback.py`). Limite: **não existe perfil Técnico em produção**, então esse perfil só foi testado localmente (58/58).
  - Depende de: T032. Pronto quando: todos os casos passam. (feito)

- [x] **T034** Checklist manual dos cenários de aceitação da spec, no site logado (SSO), com Administrador, Técnico e Usuário: **Validado pelo usuário em 2026-12-02 (\"roteiro ok\"); sem usuário Técnico em produção, a seção C não foi executada.**
  1. Técnico tenta excluir termo (tela e API) → recusado.
  2. Admin exclui termo rascunho com motivo → some, Log e Histórico gravados, aparece em Excluídos, equipamentos devolvidos.
  3. Termo assinado: editar e excluir recusados para todos.
  4. Colaborador com 2 termos vê só os dele; link de terceiro recusado.
  5. Admin edita parecer de registro do sistema → selo "Editado" e versão anterior.
  6. Admin edita termo em rascunho → Log com antes e depois; termo enviado não edita.
  7. Colaborador não vê alertas de estoque, mas vê as de checklist; Técnico vê o estoque.
  8. Dois admins: um limpa, o outro continua vendo.
  9. CPF `123.456.789-00` e telefone `(00) 91234-5678` recusados por qualquer caminho.
  10. Tudo que existia antes continua visível para os mesmos perfis.
  - Depende de: T032, T033. Pronto quando: os 10 itens estão marcados com evidência. (~2,5 h)

- [x] **T035** Publicar o cliente: merge do PR #79 na `main` e confirmação do deploy (`/version.json` no commit `c89c376`, módulos novos servidos com 200).
  - **Mudança em relação ao plano:** não foi preciso tirar `termos`, `assetHistory` e `notifications` de `SYNCED` (o `SYNCED` guarda a chave local de cada coleção e o cliente promovido depende dela). O plano B do `app_state` só entra quando a tabela não existe ou está vazia com dados na origem, o que não ocorre mais; depois da M7 ele fica inerte.
  - Depende de: T034 (invertida a pedido: o deploy veio antes do checklist, para os perfis serem testados no site real). Pronto quando: o site no ar roda com as tabelas novas. (feito em 2026-11-30)

> **Nota para a T036 (observada em 2026-12-02):** NÃO reexecutar a cópia dos dados. O `app_state` das 3 coleções está congelado desde antes das migrations (ninguém gravou nele depois) e as tabelas já evoluíram com o uso (histórico 19, notificações 59 com 25 no formato novo). Recopiar traria de volta as 26 notificações antigas empurradas pelo limite de 60. A conferência certa antes da M7 é só confirmar que `app_state.updated_at` das 3 coleções continua anterior às migrations.

- [x] **T036** Aplicar M7 (com autorização explícita) **depois** do deploy de T035. **Aplicada em 2026-12-02 (versão 20261202194405).**
  - Arquivo: `supabase/migrations/20261202194405_asset_manager_app_state_fecha_colecoes.sql` (aplicação)
  - Depende de: T035
  - Pronto quando: a linha antiga do `app_state` segue como backup, ilegível para quem não é admin, e o site continua funcionando para os três perfis. (~45 min)

- [x] **T037** Fechamento (**concluída em 2026-12-03**: `npm test` 241/241; advisor de segurança sem achados nos objetos da spec 006 — só `is_staff`/`is_admin`/`sees_requester`/`next_ticket_id` executáveis por papéis de login, necessários às políticas RLS, e as 2 RPCs públicas do termo, intencionais; #54, #55, #56 e #58 fechadas; pendências migradas para as issues #57, #60, #61, #62 e spec 007): `npm test` verde, advisor de segurança, atualizar `README`/runbook, marcar as issues #54, #55, #56 e #58 no PR e registrar o que ficou pendente.
  - Depende de: T036
  - Pronto quando: o PR descreve o que mudou e o que foi aplicado em produção. (~1 h)

---

**Resumo:** 37 tarefas, cerca de 55 h de execução. As fases 1 a 4
(T001-T031) não tocam o banco de produção; só a Fase 5 aplica migrations
(T032 e T036), cada uma com autorização explícita.
