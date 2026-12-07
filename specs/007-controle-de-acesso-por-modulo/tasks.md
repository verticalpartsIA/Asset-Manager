# Tarefas — Spec 007 (Controle de Acesso por Módulo)

Derivadas de `plan.md`, `data-model.md` e `research.md`. Cada tarefa é atômica e verificável; as dependências estão indicadas. Aplicar migração em produção exige **autorização explícita** do usuário a cada vez (padrão da spec 006).

**Entregas (um PR por entrega):** A = Fase 1 (base, sem mudar o acesso) + Fase 2 e 3 (domínio e testes); B = Fase 4 (painel); C = Fase 5 (efeito na tela); D = Fase 6 (imposição por módulo); Fase 7 fecha.

**Decisão confirmada pelo usuário em 2026-12-05:** v1 só **retira** ações abaixo do padrão do perfil; conceder acima do padrão fica fora (ver `plan.md`, risco R1).

## Fase 1 — Dados (Entrega A: base, sem mudar o acesso de ninguém)

- [x] **T001** Levantar o que cada perfil (Administrador, Técnico, Usuário) lê e grava hoje, no servidor (políticas RLS) e na carga do cliente (tabelas e coleções do `app_state`), e registrar o resultado. Os padrões do catálogo serão copiados daqui.
  - Arquivo(s): `specs/007-controle-de-acesso-por-modulo/inventario-leituras.md`
  - Pronto quando: cada tabela e coleção do `data-model.md` tem, por perfil, leitura e escrita atuais; divergências entre tela e servidor estão listadas (por exemplo, tabelas legíveis a qualquer autenticado).

- [x] **T002** Criar a migração de base com as tabelas `acesso_acoes` (catálogo + padrões), `acesso_excecoes` e `acesso_auditoria`, RLS ativo, seeds do catálogo reproduzindo o acesso atual.
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_base.sql`
  - Pronto quando: tabelas criadas localmente com RLS; seeds conferem com o FR03; nenhuma política existente foi alterada. Depende de: T001.

- [x] **T003** Criar `perfil_base()`, `pode(acao)` e `minhas_permissoes()` (SECURITY DEFINER, `search_path = ''`, revoke de `anon`/`public`, grant a `authenticated`).
  - Arquivo(s): mesma migração
  - Pronto quando: as três funções existem; `pode` devolve true para administrador, o padrão do perfil sem exceção e false com exceção de retirada. Depende de: T002.

- [x] **T004** Criar `acesso_listar_pessoas()` e `acesso_definir(alvo, retiradas)` com as validações do `data-model.md` (só administrador, alvo não administrador, não editar a si mesmo, chaves válidas e do perfil do alvo, Visualizar retirado retira o módulo) e gravação de auditoria na mesma transação.
  - Arquivo(s): mesma migração
  - Pronto quando: funções recusam com 42501 quem não é administrador; alterações gravam antes/depois; sem mudança não grava. Depende de: T003.

- [x] **T005** Revogar DML direto de `authenticated` em `acesso_excecoes` e `acesso_auditoria`, e `update/delete` de todos os papéis na auditoria (imutável).
  - Arquivo(s): mesma migração
  - Pronto quando: insert/update/delete diretos são recusados; só as funções escrevem. Depende de: T004.

- [x] **T006** Escrever o teste SQL local de RLS e funções (administrador, técnico, usuário; retirada, tentativa de conceder acima do padrão, edição de si mesmo, alvo administrador, auditoria imutável).
  - Arquivo(s): `supabase/tests/spec-007-rls.test.sql`, lendo os mesmos casos de `tests/fixtures/permissoes-casos.json` quando possível
  - Pronto quando: todas as verificações passam no banco local. Depende de: T005.

- [x] **T007** Gerar o teste de comportamento para produção com rollback (mesmo padrão da spec 006).
  - Arquivo(s): `supabase/tests/gen-spec-007-prod-rollback.py`
  - Pronto quando: script gera um bloco único que termina em rollback e devolve `falhas=0`. Depende de: T006.

- [x] **T008** Aplicar a migração de base em produção (**autorização explícita do usuário**) e rodar o teste de produção; conferir o advisor de segurança nas funções novas.
  - Arquivo(s): produção + `supabase/README.md` (tabela de migrações)
  - Pronto quando: migração aplicada; teste `falhas=0`; advisor sem achado novo; nenhuma pessoa perdeu acesso (nenhuma exceção gravada). Depende de: T007.

## Fase 2 — Domínio

- [x] **T009** Criar `public/js/domain/permissoes.js` com a constante `MODULOS` (módulos, ações, rótulos, ordem) e `padraoDoPerfil(perfil)`.
  - Arquivo(s): `public/js/domain/permissoes.js`
  - Pronto quando: catálogo igual ao FR03; padrão de Técnico e de Usuário igual ao acesso de hoje.

- [x] **T010** Adicionar `acoesEfetivas(perfil, retiradas)`, `temAcao(efetivas, chave)` e `modulosVisiveis(efetivas)`.
  - Arquivo(s): mesmo arquivo
  - Pronto quando: administrador sempre com tudo; retirada de Visualizar esconde o módulo inteiro. Depende de: T009.

- [x] **T011** Adicionar `resumoGrupo(efetivas, modulo)` (contador x/y e estado marcado, parcial ou vazio) e `alternarGrupo`.
  - Arquivo(s): mesmo arquivo
  - Pronto quando: contador e estado corretos para 0, parcial e todas as ações. Depende de: T010.

- [x] **T012** Adicionar `normalizarRetiradas(perfil, marcadas)` (recusa ação fora do perfil e conceder acima do padrão; Visualizar retirado retira todas do módulo) e `diffRetiradas(antes, depois)`.
  - Arquivo(s): mesmo arquivo
  - Pronto quando: entradas inválidas são recusadas com motivo; diff lista adicionadas e removidas. Depende de: T011.

## Fase 3 — Testes de Domínio

- [x] **T013** Testar catálogo e padrões, inclusive um teste que compara a lista de ações do módulo com o seed da migração (lendo o arquivo `.sql`).
  - Arquivo(s): `tests/domain/permissoes.test.mjs`
  - Pronto quando: teste verde e quebra se catálogo e migração divergirem. Depende de: T009, T002.

- [x] **T014** Testar `acoesEfetivas`, `temAcao`, `modulosVisiveis` (administrador, técnico, usuário; retiradas; Visualizar implicando o módulo).
  - Arquivo(s): mesmo arquivo
  - Pronto quando: cenários 1, 2 e 3 da spec cobertos em nível de domínio. Depende de: T010.

- [x] **T015** Testar `resumoGrupo`, `alternarGrupo`, `normalizarRetiradas` e `diffRetiradas` (cenários 4 e 5, recusa de conceder acima do padrão, alvo administrador).
  - Arquivo(s): mesmo arquivo e `tests/fixtures/permissoes-casos.json` (casos compartilhados com o teste SQL)
  - Pronto quando: `npm test` verde. Depende de: T012.

## Fase 4 — Interface do painel (Entrega B)

- [x] **T016** Adicionar `VP.permissoes.carregar()` (RPC `minhas_permissoes`) e `VP.acesso.listarPessoas()`, `VP.acesso.salvar()`, `VP.acesso.auditoria()` com tratamento de erro 42501 (mensagem "Sem permissão").
  - Arquivo(s): `public/vp-integration.js`
  - Pronto quando: chamadas existem e degradam sem quebrar o login se a RPC falhar (cai no padrão do perfil). Depende de: T008, T010.

- [x] **T017** Testes de sincronização/integração das novas chamadas (carregamento, salvar, erro de permissão).
  - Arquivo(s): `tests/sync/vp-integration.test.mjs`
  - Pronto quando: `npm test` verde. Depende de: T016.

- [x] **T018** Carregar `permissoes.js` no `index.html` com `?v=` e criar a seção **Configurações → Controle de Acesso** (somente administrador): lista de pessoas com busca e botão "Gerenciar acesso".
  - Arquivo(s): `public/index.html`
  - Pronto quando: teste de cache-bust verde; seção visível só ao administrador; busca funciona. Depende de: T016, T015.

- [x] **T019** Criar o painel por pessoa: cabeçalho (foto, nome, e-mail), perfil-base exibido e não editável, cartões por módulo com caixa de grupo, contador x/y e estado parcial, nota e caixas bloqueadas para administrador.
  - Arquivo(s): `public/index.html`
  - Pronto quando: visual conforme o FR02–FR06; layout responsivo e identidade do sistema. Depende de: T018.

- [x] **T020** Botão Salvar com confirmação visual, tratamento de erro e linha de resumo no Log do Sistema; mostrar a trilha de auditoria da pessoa.
  - Arquivo(s): `public/index.html`
  - Pronto quando: salvar grava exceções e auditoria; erro mostra mensagem clara. Depende de: T019.

## Fase 5 — Efeito na tela (Entrega C)

- [x] **T021** Fazer a página **Log do Sistema** exibir as entradas de auditoria de acessos (autor, pessoa afetada, antes e depois), só para o Administrador.
  - Arquivo(s): `public/index.html`, `public/vp-integration.js`
  - Pronto quando: cenário 7 da spec; alteração salva aparece no Log com antes e depois. Depende de: T020.

- [x] **T022** Carregar as ações efetivas no login e expor `temAcao(chave)` ao `index.html`; sem retirada, o comportamento atual não muda.
  - Arquivo(s): `public/index.html`, `public/vp-integration.js`
  - Pronto quando: regressão por perfil: menu e botões idênticos aos de hoje quando nada foi retirado. Depende de: T020.

- [x] **T023** Menu lateral e `showPage()` por `temAcao('<modulo>.visualizar')`, com página "Sem permissão" para acesso direto por endereço.
  - Arquivo(s): `public/index.html`
  - Pronto quando: cenário 3 da spec; nenhum dado é carregado na página bloqueada. Depende de: T022.

- [x] **T024** Botões do módulo Ativos (cadastrar, editar, alterar status, descartar, etiqueta/QR).
  - Arquivo(s): `public/index.html`
  - Pronto quando: botões somem/desabilitam conforme a ação; sem retirada, nada muda. Depende de: T023.

- [x] **T025** Botões de Estoque, Alocações e Termos (gerar; PDF só na tela).
  - Arquivo(s): `public/index.html`
  - Pronto quando: idem. Depende de: T023.

- [x] **T026** Botões de Suporte, Checklists, Histórico, Relatórios (exportar) e Log.
  - Arquivo(s): `public/index.html`
  - Pronto quando: idem. Depende de: T023.

- [x] **T027** Teste de regressão por perfil (administrador, técnico, usuário) comparando o menu e os botões antes/depois, sem retiradas.
  - Arquivo(s): `tests/ui/permissoes-regressao.test.mjs`
  - Pronto quando: teste verde; falha se algum perfil perder ou ganhar acesso sem exceção gravada. Depende de: T024, T025, T026.

## Fase 6 — Imposição no servidor (Entrega D: uma migração por módulo, cada aplicação com autorização explícita)

- [x] **T028** Migração de RLS do módulo **checklists**: acrescentar `pode('checklists.<acao>')` (políticas restritivas) à coleção `checklists` do `app_state` — as tabelas legadas `checklists`/`checklist_items`/`checklist_signatures` estão vazias e fora de uso (inventário, regra 1) —, sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_checklists.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste local verde; nenhuma política existente removida. Depende de: T008, T027.

- [x] **T029** Aplicar a migração de **checklists** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T028.

- [x] **T030** Migração de RLS do módulo **historico**: acrescentar `pode('historico.<acao>')` às políticas de `asset_history_entries` (respeitando a spec 006), sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_historico.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste explícito: Técnico com todas as ações marcadas continua **sem** editar nem excluir termo (ou registro de sistema do histórico), pois a spec 006 não é afrouxada; teste local verde; nenhuma política existente removida. Depende de: T029.

- [x] **T031** Aplicar a migração de **historico** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T030.

- [x] **T032** Migração de RLS do módulo **alocacoes**: acrescentar `pode('alocacoes.<acao>')` às políticas de `allocations`, sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_alocacoes.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste local verde; nenhuma política existente removida. Depende de: T031.

- [ ] **T033** Aplicar a migração de **alocacoes** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T032.

- [ ] **T034** Migração de RLS do módulo **estoque**: acrescentar `pode('estoque.<acao>')` às políticas de `stock_items`, `stock_usage` e coleção `supplies` do `app_state`, sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_estoque.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste local verde; nenhuma política existente removida. Depende de: T033.

- [ ] **T035** Aplicar a migração de **estoque** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T034.

- [ ] **T036** Migração de RLS do módulo **ativos**: acrescentar `pode('ativos.<acao>')` às políticas de `assets`, `asset_types`, `asset_sequences`, sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_ativos.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste local verde; nenhuma política existente removida. Depende de: T035.

- [ ] **T037** Aplicar a migração de **ativos** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T036.

- [ ] **T038** Migração de RLS do módulo **termos**: acrescentar `pode('termos.<acao>')` às políticas de `termos`, `termo_assinaturas` (respeitando a spec 006), sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_termos.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste explícito: Técnico com todas as ações marcadas continua **sem** editar nem excluir termo (ou registro de sistema do histórico), pois a spec 006 não é afrouxada; teste local verde; nenhuma política existente removida. Depende de: T037.

- [ ] **T039** Aplicar a migração de **termos** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T038.

- [ ] **T040** Migração de RLS do módulo **suporte**: acrescentar `pode('suporte.<acao>')` às políticas de `support_tickets`, `support_ticket_comments`, `support_articles`, `support_tickets_trash`, sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_suporte.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste local verde; nenhuma política existente removida. Depende de: T039.

- [ ] **T041** Aplicar a migração de **suporte** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T040.

- [ ] **T042** Migração de RLS do módulo **log**: acrescentar `pode('log.<acao>')` às políticas de `system_logs`, `acesso_auditoria`, sem remover as atuais, e escrever o teste local (ação retirada é recusada; sem exceção, comportamento idêntico ao anterior).
  - Arquivo(s): `supabase/migrations/<timestamp>_asset_manager_acesso_rls_log.sql`, `supabase/tests/spec-007-rls.test.sql`
  - Pronto quando: o Usuário continua lendo e sincronizando exatamente como no inventário; teste local verde; nenhuma política existente removida. Depende de: T041.

- [ ] **T043** Aplicar a migração de **log** em produção (**autorização explícita**), rodar o teste de comportamento com rollback e validar com os três perfis.
  - Arquivo(s): produção + `supabase/README.md`
  - Pronto quando: teste `falhas=0`; roteiro por perfil ok; ninguém perdeu acesso. Depende de: T042.

## Fase 7 — Validação e fechamento

- [ ] **T044** Roteiro manual com os cenários 1 a 10 da spec, por perfil (administrador, técnico se existir no portal, usuário), e testes pela API de que o servidor recusa ações retiradas.
  - Arquivo(s): `specs/007-controle-de-acesso-por-modulo/roteiro-validacao.md`
  - Pronto quando: todos os cenários marcados; falhas registradas e corrigidas. Depende de: T043.

- [ ] **T045** Atualizar o runbook (migrações, limite das ações só de tela, risco do último administrador no portal), rodar `npm test` e o advisor de segurança.
  - Arquivo(s): `supabase/README.md`
  - Pronto quando: documentação atualizada; testes e advisor sem pendência. Depende de: T044.

- [ ] **T046** Comentar na issue #59 o que foi entregue (parte B), citando PRs e migrações; **não fechar** enquanto a parte A (limpeza de Configurações) estiver pendente.
  - Arquivo(s): issue #59
  - Pronto quando: comentário com rodapé padrão publicado. Depende de: T045.

---

**Resumo:** 46 tarefas em 7 fases (inclui, após a análise, o inventário de leituras T001 e a exibição da auditoria no Log). As Fases 1 a 5 só tocam produção na tarefa T008 (migração de base, sem efeito no acesso); a Fase 6 aplica uma migração por módulo, cada uma com autorização explícita.
