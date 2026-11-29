# Tarefas — Spec 006: Proteção por perfil de termos, histórico e notificações

Base: `spec.md`, `research.md`, `data-model.md`, `plan.md`.
Decisões confirmadas em 2026-11-29: (1) o histórico bloqueia a exclusão do
registro da alocação vigente; (2) CPF/telefone antigos inválidos são listados
para o Administrador corrigir, e termos assinados ficam só sinalizados;
(3) cota do Storage verificada pelo usuário.

**Regras de execução**
- **Nenhuma migration é aplicada no banco** antes da Fase 5 e sem autorização
  explícita do usuário em cada aplicação (T030, T033). Nas fases 1 a 4 elas só
  são escritas e revisadas no repositório.
- Toda tarefa que mexe em `public/js/domain/` termina com `npm test` verde
  (Constituição §5).
- Estimativas são do executor (eu) e incluem teste.

---

## Fase 1 — Dados (escrever, não aplicar)

- [ ] **T001** Migration M1: `is_admin()`, `cpf_valido(text)`, `telefone_br_valido(text)`.
  - Arquivo: `supabase/migrations/20261201100000_asset_manager_is_admin_e_validacoes.sql`
  - Pronto quando: as 3 funções existem com `search_path=''`, `execute` só para `authenticated`, e o cabeçalho traz propósito, ordem e reversão. (~45 min)

- [ ] **T002** Migration M2: tabela `termos`, gatilho `termos_protege` (delete físico proibido; assinado imutável olhando o status e `termo_assinaturas`; exclusão lógica com motivo; valida CPF/telefone só se mudou), RLS (admin tudo; técnico lê não excluídos; colaborador lê os próprios não excluídos), visão `termos_dados_invalidos`, cópia idempotente do `app_state` sem apagar a origem.
  - Arquivo: `supabase/migrations/20261201100100_asset_manager_termos_tabela.sql`
  - Depende de: T001
  - Pronto quando: política e gatilho cobrem FR01-FR04, FR08, FR09 e FR12; `retain_until = deleted_at + 5 anos`; reversão documentada. (~2 h)

- [ ] **T003** Migration M3: tabela `asset_history_entries` (sem FK para o ativo), gatilho `historico_protege` (só admin altera; só campos permitidos; empilha versão em `versions`; exclusão lógica com motivo; **bloqueia excluir registro de alocação vigente** e registro ligado a termo assinado), RLS (staff lê tudo; usuário lê o histórico dos dispositivos que detém), cópia idempotente de `assetHistory`.
  - Arquivo: `supabase/migrations/20261201100200_asset_manager_historico_tabela.sql`
  - Depende de: T001
  - Pronto quando: cobre FR05, FR11 (estrutura), FR12 e a decisão 1; reversão documentada. (~2,5 h)

- [ ] **T004** Migration M4: `notificacoes` (audiência `equipe`/`usuario`) e `notificacao_leituras` (por usuário), RLS conforme `data-model.md`, cópia idempotente de `notifications` (todas migram como não lidas).
  - Arquivo: `supabase/migrations/20261201100300_asset_manager_notificacoes_tabelas.sql`
  - Depende de: T001
  - Pronto quando: usuário comum não lê `audience='equipe'`; leituras só do próprio usuário (FR06, FR07). (~1,5 h)

- [ ] **T005** Migration M5: bucket privado `am-anexos` e políticas de `storage.objects` (leitura staff ou dono do termo; escrita staff; alterar/apagar só admin e nunca sob termo assinado). Limite de tamanho e tipos MIME conforme a cota verificada pelo usuário.
  - Arquivo: `supabase/migrations/20261201100400_asset_manager_storage_anexos.sql`
  - Depende de: T001, T002
  - Pronto quando: cobre FR10; o limite de tamanho do arquivo está explícito no cabeçalho. (~1,5 h)

- [ ] **T006** Migration M6: `purgar_excluidos()` e agendamento por `pg_cron` apenas se a extensão existir; nunca apaga termo assinado.
  - Arquivo: `supabase/migrations/20261201100500_asset_manager_retencao_purga.sql`
  - Depende de: T002, T003
  - Pronto quando: a função só atinge `retain_until < now()` de registros excluídos logicamente. (~1 h)

- [ ] **T007** Migration M7: tira `notifications` da escrita aberta do `app_state` e restringe a leitura de `termos`, `assetHistory` e `notifications` a `is_admin()` (backup). **Escrita agora, aplicação só em T033.**
  - Arquivo: `supabase/migrations/20261201100600_asset_manager_app_state_fecha_colecoes.sql`
  - Depende de: T002, T003, T004
  - Pronto quando: cabeçalho diz em letras claras "aplicar por último, depois de T032"; reversão recria as políticas de `20261129170000`. (~1 h)

- [ ] **T008** Runbook de aplicação e reversão.
  - Arquivo: `supabase/README.md` (nova seção) e `supabase/tests/spec-006-rls.sql`
  - Depende de: T001-T007
  - Pronto quando: traz contagem antes/depois por coleção, ordem de aplicação M1→M6 e depois M7, script SQL de RLS por perfil (técnico não edita/exclui; usuário só vê os seus termos e nenhuma notificação de equipe; assinado recusa update e exclusão; delete físico recusado) e script de paridade CPF/telefone. (~2 h)

## Fase 2 — Domínio (`public/js/domain/`, funções puras)

- [ ] **T009** `termos.js`: `podeEditarTermo(termo, perfil)`, `podeExcluirTermo(termo, perfil)` (assinado → falso; só admin), `validarMotivoExclusao(texto)`, `termosVisiveis(lista, usuario)`, `marcarExcluido(termo, usuario, motivo, agora)`.
  - Arquivo: `public/js/domain/termos.js`
  - Pronto quando: exporta as funções, publica em `window.TermosDomain` e não quebra os testes atuais. (~1 h)

- [ ] **T010** `historicoEdicao.js` (novo): `podeEditarRegistro`, `camposEditaveis`, `aplicarEdicao` (empilha versão, rejeita campo estrutural), `podeExcluirRegistro` (bloqueia alocação vigente e termo assinado), `materializarAutomaticos(alocacoes, chamados, existentes)` com ids determinísticos.
  - Arquivo: `public/js/domain/historicoEdicao.js`
  - Pronto quando: publica em `window.HistoricoEdicaoDomain`. (~2 h)

- [ ] **T011** `notificacoes.js`: `aplicarLeituras(lista, leituras)`, `marcarLidas`, `limparVisiveis`, `audienciaDe(tipo)`.
  - Arquivo: `public/js/domain/notificacoes.js`
  - Pronto quando: mantém as funções da Fase 1 funcionando. (~1 h)

- [ ] **T012** `retencao.js` (novo): `calcularRetencao(deletedAt)` (+5 anos, trata 29/02) e `venceu(retainUntil, agora)`.
  - Arquivo: `public/js/domain/retencao.js`
  - Pronto quando: publica em `window.RetencaoDomain`. (~30 min)

## Fase 3 — Testes de domínio (`tests/domain/*.test.mjs`)

- [ ] **T013** Testes de `termos.js` novos: assinado nunca editável nem excluível, só admin, motivo vazio recusado, colaborador vê só os seus e nunca os excluídos, `marcarExcluido` registra autor/data/motivo.
  - Depende de: T009. Pronto quando: `npm test` verde. (~1 h)

- [ ] **T014** `tests/domain/historicoEdicao.test.mjs`: campo estrutural rejeitado, versão empilhada, exclusão bloqueada (alocação vigente; termo assinado), materialização idempotente.
  - Depende de: T010. Pronto quando: `npm test` verde. (~1,5 h)

- [ ] **T015** Testes de `notificacoes.js` novos: leituras por usuário, limpar não afeta outro usuário, usuário comum sem notificação de equipe.
  - Depende de: T011. Pronto quando: `npm test` verde. (~45 min)

- [ ] **T016** `tests/domain/retencao.test.mjs`: 5 anos, 29/02, vencido e não vencido.
  - Depende de: T012. Pronto quando: `npm test` verde. (~30 min)

- [ ] **T017** Casos compartilhados de CPF/telefone: mover a tabela de casos (incluindo os da issue #56) para `tests/fixtures/documentos-casos.json`, usada por `documentos.test.mjs` e referenciada no script SQL do runbook.
  - Depende de: T008. Pronto quando: o mesmo conjunto roda em JS e está replicado no SQL. (~1 h)

## Fase 4 — Interface e integração

- [ ] **T018** `PROMOTED.termos` (`termoToDb`, `autoritativa`, `semPlanoB`, `novosComInsert`) com tolerância a tabela ausente.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T002, T009
  - Pronto quando: sem a tabela no banco o app segue local sem alarme. (~1,5 h)

- [ ] **T019** `PROMOTED.assetHistory` → `asset_history_entries`.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T003, T010
  - Pronto quando: idem T018. (~1 h)

- [ ] **T020** `PROMOTED.notifications` → `notificacoes` + carga e gravação de `notificacao_leituras`.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T004, T011
  - Pronto quando: "lida" e "limpar" gravam só nas leituras do usuário. (~2 h)

- [ ] **T021** Proteção no `savePromoted`: para `termos` e `assetHistory`, itens removidos do array **nunca** viram `delete` (exclusão é `update` de `deleted_*`); registra aviso.
  - Arquivo: `public/vp-integration.js`
  - Depende de: T018, T019
  - Pronto quando: simular remoção local não gera DELETE. (~45 min)

- [ ] **T022** Termos: botões Editar/Excluir só para admin (via domínio), modal de exclusão com motivo obrigatório; ao confirmar, devolver equipamentos (`reverterAlocacoesDoTermo` + `aplicarAtomicamente`) e só então marcar excluído, com Log e Histórico.
  - Arquivo: `public/index.html`
  - Depende de: T009, T018
  - Pronto quando: termo rascunho/enviado excluído devolve os equipamentos; termo assinado não mostra os botões. (~4 h)

- [ ] **T023** Termos: filtro "Excluídos" para o Administrador.
  - Arquivo: `public/index.html`
  - Depende de: T022
  - Pronto quando: excluídos aparecem só ao admin, com motivo, autor e data. (~1 h)

- [ ] **T024** "Meus termos" para o Usuário: mostrar a aba, liberar em `showPage` e listar só os termos dele (PDF incluso).
  - Arquivo: `public/index.html`
  - Depende de: T018
  - Pronto quando: colaborador vê só os próprios e o link direto de outro termo é recusado. (~2 h)

- [ ] **T025** Histórico: trocar `prompt()` por modal de edição, selo "Editado" (autor/data), lista de versões e exclusão lógica com motivo.
  - Arquivo: `public/index.html`
  - Depende de: T010, T019
  - Pronto quando: só o admin vê os botões; campos estruturais ficam bloqueados. (~4 h)

- [ ] **T026** Materializar uma vez os registros automáticos (`AUTO-AL-*`, `AUTO-TK-*`) quando um membro da equipe carregar e parar de gerar os virtuais.
  - Arquivo: `public/index.html`
  - Depende de: T010, T019, T025
  - Pronto quando: rodar duas vezes não duplica nada. (~2 h)

- [ ] **T027** Notificações: aplicar as leituras por usuário em contador, painel, "Marcar todas" e "Limpar".
  - Arquivo: `public/index.html`
  - Depende de: T011, T020
  - Pronto quando: um limpar não altera o que o outro usuário vê. (~1,5 h)

- [ ] **T028** Mensagens claras de recusa (erro de permissão do banco → texto amigável) nas ações de termos e histórico.
  - Arquivo: `public/index.html`
  - Depende de: T022, T025
  - Pronto quando: tentativa recusada mostra mensagem e não deixa estado local divergente. (~1 h)

- [ ] **T029** Carregar os novos módulos de domínio (`historicoEdicao.js`, `retencao.js`) com `<script type="module">` versionado.
  - Arquivo: `public/index.html`
  - Depende de: T010, T012
  - Pronto quando: `window.HistoricoEdicaoDomain` e `window.RetencaoDomain` existem no navegador. (~15 min)

- [ ] **T029b** Tela do Administrador para corrigir CPF/telefone inválidos (lista de `termos_dados_invalidos`; assinados só sinalizados).
  - Arquivo: `public/index.html`
  - Depende de: T002, T018, T022
  - Pronto quando: corrigir um termo não assinado passa pela validação; assinado aparece como "não editável". (~2 h)

## Fase 5 — Aplicação e validação

- [ ] **T030** Aplicar M1→M6 em produção, **uma por vez, com autorização explícita do usuário**, anotando contagens antes e depois de cada cópia de dados.
  - Depende de: T001-T008, T018-T029b
  - Pronto quando: contagens batem com o `app_state` e o advisor de segurança do Supabase mostra 0 achados. (~1,5 h)

- [ ] **T031** Rodar o script de RLS por perfil (`supabase/tests/spec-006-rls.sql`) e a paridade CPF/telefone no banco.
  - Depende de: T030
  - Pronto quando: todos os casos do script passam. (~1 h)

- [ ] **T032** Checklist manual dos 9 cenários de aceitação da spec, no site logado (SSO), com Administrador, Técnico e Usuário:
  1. Técnico tenta excluir termo (tela e API) → recusado.
  2. Admin exclui termo rascunho com motivo → some, log e histórico gravados, aparece em Excluídos, equipamentos devolvidos.
  3. Termo assinado: editar e excluir recusados para todos.
  4. Colaborador com 2 termos vê só os dele; link de terceiro recusado.
  5. Admin edita parecer de registro do sistema → selo "Editado" e versão anterior.
  6. Colaborador não vê alertas de estoque; Técnico vê.
  7. Dois admins: um limpa, o outro continua vendo.
  8. CPF `123.456.789-00` e telefone `(00) 91234-5678` recusados por qualquer caminho.
  9. Tudo que existia antes continua visível para os mesmos perfis.
  - Depende de: T030, T031. Pronto quando: os 9 itens estão marcados com evidência. (~2 h)

- [ ] **T033** Aplicar M7 (com autorização) e remover `termos`, `assetHistory` e `notifications` de `SYNCED`.
  - Arquivos: `supabase/migrations/20261201100600_…sql` (aplicação), `public/vp-integration.js`
  - Depende de: T032
  - Pronto quando: o app funciona só com as tabelas novas e a linha antiga do `app_state` segue como backup. (~1,5 h)

- [ ] **T034** Fechamento: `npm test` verde, advisor de segurança, atualizar `README`/runbook, marcar as issues #54, #55, #56 e #58 no PR e registrar o que ficou pendente.
  - Depende de: T033
  - Pronto quando: PR descreve o que mudou e o que foi aplicado em produção. (~1 h)

---

**Resumo:** 35 tarefas, cerca de 50 h de execução. Fases 1 a 4
(T001-T029b) não tocam o banco de produção; só a Fase 5 aplica migrations.
