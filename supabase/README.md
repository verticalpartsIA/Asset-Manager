# Migrations — schema `asset_manager` (projeto Core `ubdkoqxfwcraftesgmbw`)

Este diretório versiona o schema do Asset Manager, que vive **isolado** no
schema `asset_manager` do Supabase do vpsistema (Core). A identidade de
usuário reusa `public.profiles` — nada em `public` é alterado.

## Ordem das migrations

| Arquivo | Aplicada? | O quê |
| --- | --- | --- |
| `20260810030533_asset_manager_schema_structure.sql` | ✅ | Schema + 20 tabelas + índices + triggers `updated_at` |
| `20260810030555_asset_manager_rls_and_grants.sql` | ✅ | RLS (permissiva inicial) + grants (authenticated/service_role; anon fora) |
| `20260810030624_asset_manager_seed_reference.sql` | ✅ | Seed de departamentos, cargos e tipos de ativo |
| `20260810111650_asset_manager_hybrid_bridge.sql` | ✅ | `details` jsonb + tabela `app_state` (ponte JSONB) |
| `20260810140305_asset_manager_mirror_keys.sql` | ✅ | `app_id`/`details` p/ espelho de employees/allocations (issue #3) |
| `20260810150000_asset_manager_rls_by_role.sql` | ✅ | RLS por papel (issue #1) — leitura p/ todos, escrita só staff (Administrador via `profiles.level`); `app_state` mantém insert/update abertos, delete só staff |
| `20261002163713_asset_manager_termos_assinatura.sql` | ✅ | Termos de responsabilidade (issue #46): `termo_assinaturas`, RPCs públicas `termo_publico_obter`/`termo_publico_assinar` (token com hash, expiração, IP/UA, rate limit). Aplicada em 2026-10-02. |
| `20261129033003_asset_manager_app_state_termos_somente_staff.sql` | ✅ | `app_state`: a coleção `termos` passa a ser lida e gravada só por staff; as demais coleções não mudam. Aplicada em 2026-11-29 (versão 20261129033003). Reversão no comentário do arquivo. |
| `20261129143927_asset_manager_chamados_comentarios_artigos.sql` | ✅ | Lote 6: tabelas `support_tickets`, `support_tickets_trash`, `support_ticket_comments`, `support_articles` (prefixo `support_` porque o schema já tinha `tickets`/`ticket_messages`/`ticket_attachments`/`knowledge_articles` legados, vazios e não usados) com RLS por perfil (staff vê tudo; solicitante e gestor direto veem os chamados; comentário interno só staff), `next_ticket_id()`, e `tickets`/`ticketsTrash`/`comments` saem da escrita aberta do `app_state`. Aplicada em 2026-11-29 (versão 20261129143927). Teste: `tests/lote-6-rls.test.sql`. Reversão no comentário do arquivo. |
| `20261129200507_asset_manager_is_admin_e_validacoes.sql` | ✅ | Spec 006 / M1: `is_admin()`, `cpf_valido()`, `telefone_br_valido()`. Aplicada em 2026-11-29 (versão 20261129200507); verificada com consultas de CPF/telefone e `is_admin()` sem sessão = false. |
| `20261129202627_asset_manager_termos_tabela.sql` | ✅ | Spec 006 / M2: tabela `termos` (RLS por perfil, assinado imutável, exclusão lógica com motivo, validação de CPF/telefone), visão `termos_dados_invalidos`, cópia de `app_state['termos']`. Aplicada em 2026-11-29 (versão 20261129202627): 3 termos copiados de 3 na origem, que foi preservada. Complementar `20261129203935` (revoke execute do gatilho). |
| `20261129213348_asset_manager_historico_tabela.sql` | ✅ | Spec 006 / M3: `asset_history_entries` (sem FK para o ativo; só Administrador edita parecer/fotos; versões; exclusão lógica), cópia de `assetHistory`. Aplicada em 2026-11-29 (versão 20261129213348): 15 registros copiados de 15, `details` idêntico à origem, que foi preservada. Advisor sem alertas novos. |
| `20261129215023_asset_manager_notificacoes_tabelas.sql` | ✅ | Spec 006 / M4: `notificacoes` (audiência equipe/todos/usuario) e `notificacao_leituras` (lida/limpa por usuário), cópia de `notifications`. Aplicada em 2026-11-29 (versão 20261129215023): 60 notificações copiadas de 60 (todas de estoque → equipe), `details` idêntico, origem preservada. Advisor sem alertas novos. |
| `20261130000239_asset_manager_storage_anexos.sql` | ✅ | Spec 006 / M5: bucket privado `am-anexos` (10 MB por arquivo; JPG, PNG, WEBP e PDF) e 4 políticas de `storage.objects`. Aplicada em 2026-11-30 (versão 20261130000239); os buckets `admissao-documentos` e `avatars` seguem intactos. Limite de 10 MB **definitivo** (decisão de 2026-12-03, por recomendação): cobre fotos de celular (3 a 5 MB) e PDFs de termo (menos de 1 MB), e fica abaixo do teto do plano. |
| `20261130003739_asset_manager_retencao_purga.sql` | ✅ | Spec 006 / M6: `purgar_excluidos()` (retenção de 5 anos; só o `service_role` executa) e job `am_purgar_excluidos` às 03:41 (UTC) todo dia. Aplicada em 2026-11-30 (versão 20261130003739); a primeira execução apagou 0 registros (nada excluído ainda). |
| `20261202194405_asset_manager_app_state_fecha_colecoes.sql` | ✅ | Spec 006 / M7: `termos`, `assetHistory` e `notifications` passam a ser lidas só por Administrador no `app_state` (backup) e `notifications` sai da escrita aberta. Aplicada em 2026-12-02 (versão 20261202194405), depois do deploy do cliente novo e de confirmar que o `app_state` das 3 coleções não recebia gravações desde antes das migrations. Backups intactos (3 termos, 15 registros de histórico, 60 notificações). |

## Como aplicar

O deploy do site (GitHub Actions → Hostinger) é **estático** e **não** roda
migrations. Aplique-as no banco por um destes caminhos:

- **Supabase CLI**: `supabase link --project-ref ubdkoqxfwcraftesgmbw && supabase db push`
- **Dashboard**: SQL Editor, colando o conteúdo do arquivo.
- **MCP/API**: `apply_migration` (foi como as ✅ acima foram aplicadas).

> As migrations ✅ foram aplicadas via MCP e depois **exportadas** para cá a
> partir de `supabase_migrations.schema_migrations` (fonte de verdade), para o
> schema ser reproduzível a partir do repositório (issue #5).

## Spec 006 — runbook de aplicação e reversão (termos, histórico e notificações)

Spec: `specs/006-protecao-por-perfil-termos-historico-notificacoes/`. **Nada disso foi aplicado em produção.**
Cada aplicação exige autorização explícita do usuário.

### Antes de começar
1. Conferir o que já está aplicado (`list_migrations`). **Atenção:** `20261129170000` (Lote 6) cria `asset_manager.tickets`
   com `create table if not exists`, mas a estrutura inicial (`20260810030533`) já criou uma `tickets` com outras colunas
   (`id uuid`, `employee_id`…). Num banco criado só a partir deste repositório o Lote 6 falha em `requester_id`. Confirmar
   como ele foi aplicado em produção antes da M7, que recria as políticas do `app_state` a partir dele.
2. Registrar as contagens de origem (guardar o resultado):
   ```sql
   select collection, jsonb_array_length(data) as n
   from asset_manager.app_state
   where collection in ('termos','assetHistory','notifications');
   ```
3. Backup lógico dessas três linhas (`copy (select * from asset_manager.app_state where collection in (...)) to ...`).

### Ordem de aplicação
M1 → M2 → M3 → M4 → M5 → M6 (cada uma: aplicar, conferir, seguir). **M7 só depois** de publicar o cliente sem as
coleções antigas e de validar por perfil (Administrador, Técnico, Usuário).

### Conferência depois de cada cópia de dados
```sql
select 'termos' t, count(*) from asset_manager.termos
union all select 'historico', count(*) from asset_manager.asset_history_entries
union all select 'notificacoes', count(*) from asset_manager.notificacoes;
-- tem que bater com as contagens de origem (registros sem "id" não são copiados: conferir a diferença)
select id, status, details->>'colaborador_nome' from asset_manager.termos where colaborador_id is null; -- sem vínculo: o dono não os vê
select * from asset_manager.termos_dados_invalidos;                                                  -- CPF/telefone a corrigir
```

### Testes
- `supabase/tests/spec-006-rls.test.sql` — 58 verificações de RLS, gatilhos, purga e paridade de CPF/telefone, tudo
  dentro de uma transação desfeita no fim. Esperado: `falhas = 0`. Rode com `psql -f` num branch ou depois de aplicar.
- Advisor de segurança do Supabase depois de cada migration (esperado: 0 achados).

### Teste de comportamento em produção (T033, 2026-12-02)
`supabase/tests/gen-spec-006-prod-rollback.py <id_admin> <id_colaborador_dono_de_termo> <id_colaborador_sem_termo>` gera um
único bloco `DO` que usa perfis reais, troca de papel (`anon` e `authenticated`) e termina em erro proposital (rollback
total). **Resultado em produção: `falhas=0 total=45`**, depois do qual não sobrou linha de teste e os 3 termos reais
seguiram intactos. Cobre: anônimo sem leitura; colaborador vê só os próprios termos e não vê alerta de estoque; não edita,
não cria termo nem alerta de equipe; só grava a própria leitura; Administrador edita rascunho, não grava CPF/telefone
inválido, não apaga fisicamente, não altera nem exclui termo assinado; sincronização `enviado → assinado`; exclusão
lógica com motivo, autor e retenção de 5 anos; histórico com versões, campos estruturais protegidos e exclusão
bloqueada quando ligado a termo assinado; purga dos vencidos. **Não há perfil Técnico em produção** (só Administrador,
Colaborador e Líder): o Técnico é coberto apenas pelo teste local (`spec-006-rls.test.sql`).

### Reversão
Cada migration traz a reversão no cabeçalho. Ordem inversa (M7 → M1). Como a origem do `app_state` nunca é apagada, a
reversão das cópias não perde dado, **exceto** o que for gravado só nas tabelas novas depois da publicação do cliente novo
(exportar antes de reverter).

## Spec 007 — controle de acesso por módulo (Entrega A)
- Migração `20261205231500_asset_manager_acesso_base.sql`: catálogo de 25 ações, exceções por pessoa (v1: só retiram), auditoria imutável e as funções `pode`, `minhas_permissoes`, `acesso_listar_pessoas`, `acesso_definir`. **Não altera nenhuma política existente**: sem exceções gravadas, todos mantêm o acesso de hoje. Status: **aplicada em produção em 2026-12-06** (T008); teste de comportamento com rollback em produção: falhas=0 total=31; tabelas de exceções e auditoria seguem vazias. O advisor de segurança só aponta `acesso_definir`/`acesso_listar_pessoas` como SECURITY DEFINER executáveis por `authenticated` — intencional: ambas exigem `is_admin()` internamente (42501 caso contrário), mesmo padrão das demais funções do schema.
- Testes locais: `supabase/tests/harness-local.sql` prepara um Postgres descartável; depois `supabase/tests/spec-007-rls.test.sql` (73 verificações, esperado `falhas = 0`).
- Teste em produção com rollback: `python3 supabase/tests/gen-spec-007-prod-rollback.py <id_admin> <id_colab_1> <id_colab_2>` e rodar o bloco gerado (esperado `falhas=0 total=31`).

### Spec 007 — Entrega D (imposição no servidor, um módulo por migração)
- Cada módulo vira uma migração de políticas **restritivas** (somam-se às atuais; nenhuma é removida) consultando `pode()`. Sem exceção gravada, o comportamento é idêntico ao de hoje.
- `20261206030000_asset_manager_acesso_rls_checklists.sql` (T028): coleção `checklists` do `app_state` — leitura exige `checklists.visualizar`; escrita exige `criar` **ou** `executar` (as duas gravam na mesma linha JSONB; a separação fina fica na tela); exclusão exige `criar`. Status: **aplicada em produção em 2026-12-06** (T029); teste de comportamento com rollback `falhas=0 total=10`; `acesso_excecoes`/`acesso_auditoria` seguem vazias; 4 políticas antigas do `app_state` preservadas.
- Teste em produção com rollback: `python3 supabase/tests/gen-spec-007-prod-rollback-rls.py checklists <id_admin> <id_usuario>` (esperado `falhas=0 total=10`).
- `20261206040000_asset_manager_acesso_rls_historico.sql` (T030): função `acao_retirada(acao)` (true só quando o perfil tem a ação por padrão e ela foi retirada) + 2 políticas restritivas em `asset_history_entries` (leitura e inserção bloqueadas se `historico.visualizar` foi retirado). Usa `acao_retirada` e não `pode` porque o Usuário lê o histórico do ativo que tem alocado sem ter `historico.visualizar` no padrão; a spec 006 não é afrouxada (editar/excluir segue só do Administrador). Status: **aplicada em produção em 2026-12-06** (T031); teste de comportamento com rollback `falhas=0 total=6`; sem resíduo (ativos/histórico/alocações de teste, exceções e auditoria em 0); testada localmente com 106 verificações (`falhas=0`). Teste de produção: `gen-spec-007-prod-rollback-rls.py historico <id_admin> <id_usuario>` (esperado `falhas=0 total=6`).
- `20261207010000_asset_manager_acesso_rls_alocacoes.sql` (T032): 4 políticas restritivas em `allocations` via `acao_retirada` (leitura: `alocacoes.visualizar`; inserção: `criar`; alteração: `encerrar`; exclusão: `criar` ou `encerrar`). O cliente grava só o que mudou (nova alocação = INSERT, devolução = UPDATE). O Usuário segue lendo a própria alocação vigente. Status: escrita e testada localmente (123 verificações, `falhas=0`); **aplicação em produção aguardando autorização (T033)**. Teste de produção: `gen-spec-007-prod-rollback-rls.py alocacoes <id_admin> <id_usuario>` (esperado `falhas=0 total=7`; só prova "nada muda", pois não há Técnico no portal).

