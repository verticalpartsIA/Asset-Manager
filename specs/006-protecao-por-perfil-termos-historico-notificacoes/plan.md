# Plano técnico — Spec 006: Proteção por perfil de termos, histórico e notificações

Base: `spec.md` (com Decisões de Clarificação), `research.md`, `data-model.md`.

## Conformidade com a Constituição (`CLAUDE.md`)

| Decisão | Regra que a justifica |
| --- | --- |
| Tabelas por registro com RLS por linha para `termos`, histórico e notificações | §3 "RLS sempre ativo em toda tabela com dado sensível ou específico de usuário/papel" |
| Nenhuma `service_role` no cliente; só `anon`/sessão autenticada | §3 |
| Regras (quem edita, o que é visível, retenção, validação) em módulos puros de `public/js/domain/` com testes | §3 (regra de negócio fora de handlers) e §5 |
| Toda mudança de schema em **migration nova** com timestamp; nenhuma editada | §3 e §7 |
| Sem bundler/framework/biblioteca nova; Storage é parte da stack autorizada | §2 e §3 |
| Perfis declarados por funcionalidade (Administrador, Técnico, Usuário) | §4 (tabela na spec) |

## Decisões já fechadas (2026-11-29)

1. **Alocação vigente no histórico:** o gatilho bloqueia excluir o registro de uma alocação ainda vigente; editar o parecer continua permitido.
2. **CPF/telefone antigos inválidos:** lista para o Administrador corrigir; termo assinado só sinalizado.
3. **Cota do Storage:** verificada pelo usuário. Falta informar o **limite de tamanho por arquivo** para fixá-lo no bucket (T005).
4. **Notificações (A3, opção a):** só `estoque` é de equipe; os demais tipos continuam visíveis a todos.
5. **Edição de termo (A4, opção a):** só termo em **rascunho** é editável; a regra fica no domínio e na interface, com Log de antes e depois.

## Migrations (todas novas, em ordem)

Timestamps a partir de `20261201100000`, seguindo o padrão
`<timestamp>_asset_manager_<descricao>.sql`. Cada arquivo traz no cabeçalho o
propósito, a ordem de aplicação e a **reversão**.

| # | Arquivo | Conteúdo |
| --- | --- | --- |
| M1 | `…_is_admin_e_validacoes.sql` | `is_admin()`, `cpf_valido`, `telefone_br_valido` |
| M2 | `…_termos_tabela.sql` | tabela `termos`, gatilho, RLS, visão de inválidos, cópia de dados do `app_state` |
| M3 | `…_historico_tabela.sql` | `asset_history_entries`, gatilho, RLS, cópia de dados |
| M4 | `…_notificacoes_tabelas.sql` | `notificacoes`, `notificacao_leituras`, RLS, cópia de dados |
| M5 | `…_storage_anexos.sql` | bucket `am-anexos` e políticas de `storage.objects` |
| M6 | `…_retencao_purga.sql` | `purgar_excluidos()` + agendamento condicional |
| M7 | `…_app_state_fecha_colecoes.sql` | tira `notifications` da escrita aberta; restringe leitura das três coleções antigas a `is_admin()` (aplicada **por último**, depois de validar M2-M4 em produção) |

**Aplicação:** o deploy estático não roda migrations. Aplicar uma a uma, com
contagem antes/depois (runbook em `supabase/tests/` ou `supabase/README.md`),
**somente com autorização explícita do usuário**. Validar com o advisor de
segurança do Supabase (esperado: 0 achados) e testes SQL (ver Testes).

## Módulos de domínio (`public/js/domain/`) — puros, com testes em `tests/domain/`

| Módulo | Funções novas | Testa |
| --- | --- | --- |
| `termos.js` (alterado) | `podeEditarTermo(termo, perfil)` (só Administrador e só rascunho), `camposEditaveisTermo(termo)`, `aplicarEdicaoTermo(termo, mudancas, usuario, agora)` (devolve o termo novo e o par antes/depois para o Log), `podeExcluirTermo(termo, perfil)` (assinado → falso), `validarMotivoExclusao(texto)`, `termosVisiveis(lista, usuario)`, `marcarExcluido(termo, usuario, motivo, agora)` | FR01-FR04, FR12 |
| `historicoEdicao.js` (novo) | `podeEditarRegistro`, `camposEditaveis`, `aplicarEdicao(registro, mudancas, usuario, agora)` (empilha versão, rejeita campo estrutural), `podeExcluirRegistro(registro, contexto)`, `materializarAutomaticos(alocacoes, chamados, existentes)` | FR05, FR11 |
| `notificacoes.js` (alterado) | `aplicarLeituras(lista, leituras)`, `marcarLidas(leituras, ids, usuario, agora)`, `limparVisiveis(...)`, `audienciaDe(tipo)` (`estoque` → `equipe`; demais → `todos`) | FR06, FR07 |
| `retencao.js` (novo) | `calcularRetencao(deletedAt)` (+5 anos, tratando 29/02), `venceu(retainUntil, agora)` | FR12 |
| `documentos.js` (existente) | sem mudança; serve de **fonte da tabela de casos** espelhada em SQL | FR08 |

Todos exportam e, no navegador, publicam em `window.<Nome>Domain` como os
módulos atuais, e entram em `index.html` com `<script type="module">` versionado.

## Camada de dados (`public/vp-integration.js`)

1. Adicionar ao `PROMOTED`:
   `termos` (`table:'termos'`, `toDb: termoToDb`, `autoritativa`, `semPlanoB`, `novosComInsert`),
   `assetHistory` (`table:'asset_history_entries'`, idem),
   `notifications` (`table:'notificacoes'`, idem), seguindo `ticketToDb`/`idDe`.
2. `savePromoted` **nunca remove** termos/histórico: exclusão é `update` de
   `deleted_*`. Guarda no código: para estas coleções, `removed` é ignorado e
   registrado como aviso (evita `delete` indevido).
3. Leituras por perfil já vêm filtradas pela RLS (colaborador só recebe os
   seus termos; Administrador recebe também os excluídos).
4. `notificacao_leituras`: carregar as do usuário e aplicar com
   `NotificacoesDomain.aplicarLeituras`; "Marcar lidas"/"Limpar" gravam só
   nessa tabela.
5. Remover `termos`, `assetHistory`, `notifications` de `SYNCED` (e do
   plano B) **só no passo final**, depois de validar produção.
6. Tolerância a tabela ausente (`ehTabelaAusente`) mantida: código pode ir ao
   ar antes das migrations.

## Interface (`public/index.html`) — só orquestra, sem regra inline

- **Termos:** botões Editar/Excluir (somente Administrador, via
  `TermosDomain.podeEditarTermo/podeExcluirTermo`); **Editar** só aparece em
  termo em rascunho e grava no Log o antes e o depois; modal de exclusão com
  motivo obrigatório; ao confirmar: devolver equipamentos
  (`reverterAlocacoesDoTermo` + `aplicarAtomicamente`, já existentes), marcar
  excluído e, **se a marcação falhar, desfazer a devolução** (compensação); filtro "Excluídos" (Administrador); página "Meus
  termos" para o Usuário (hoje a aba é oculta e bloqueada em `showPage`).
- **Histórico:** substituir `prompt()` por modal; selo "Editado" (autor/data);
  histórico de versões; exclusão com motivo; materialização dos registros
  automáticos uma única vez por staff, com gravação que ignora duplicados
  (duas pessoas materializando ao mesmo tempo não derrubam o lote).
- **Notificações:** Técnico passa a ver estoque (já feito na Fase 1);
  leituras por usuário.
- Mensagem clara de recusa quando o banco devolve erro de permissão
  (`ehErroDePermissao`).

## Ordem de implementação (fluxo seguro)

1. Domínio + testes (`termos`, `historicoEdicao`, `notificacoes`, `retencao`) — sem tocar no banco.
2. Migrations M1-M6 escritas e revisadas (arquivos no repositório, **não aplicadas**).
3. Cliente: `PROMOTED` + telas, com tolerância a tabela ausente (publicável antes das migrations).
4. Runbook de aplicação e reversão em `supabase/` (contagens, queries de verificação, plano de backup da linha do `app_state`).
5. **Aplicar M1→M6 em produção com autorização**, validar por perfil (Administrador, Técnico, Usuário) no site logado.
6. **Publicar o cliente já sem as coleções antigas** (merge na `main`, deploy) e só então aplicar M7. Aplicar M7 antes quebraria abas com o cliente antigo em cache.

## Testes

- `npm test` (`node --test`): casos novos por módulo de domínio; nenhuma
  tarefa fecha com teste quebrado (§5).
- **Paridade CPF/telefone JS ↔ SQL:** a mesma tabela de casos (válidos e
  inválidos, inclusive os da issue #56) roda em `tests/domain/` e num script
  SQL de verificação no runbook.
- **Testes de RLS** (script SQL no runbook, executado como cada perfil):
  Técnico não edita/exclui termo nem histórico; Usuário vê só os seus
  termos; Usuário não lê notificações de equipe; termo assinado recusa
  update e exclusão lógica; delete físico recusado em todas as tabelas.
- Verificação manual no site logado (SSO) por perfil, na ordem dos cenários
  de aceitação da spec.

## Riscos e mitigação

Ver tabela de riscos em `research.md`. Principais: perda de dados na cópia
(mitigada por cópia idempotente + linha de backup + contagens), e janela em
que o código novo roda sem a migration (mitigada por tolerância a tabela
ausente).

## Fora deste plano

Modelos CLT/PJ e PDF oficial (#61), co-responsabilidade (#62), permissões
por módulo (#59-B), QR/etiquetas (#60), fotos no cadastro de ativo (#57)
— apenas a base de Storage é criada aqui.
