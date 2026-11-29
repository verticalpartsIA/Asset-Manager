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

## Como aplicar

O deploy do site (GitHub Actions → Hostinger) é **estático** e **não** roda
migrations. Aplique-as no banco por um destes caminhos:

- **Supabase CLI**: `supabase link --project-ref ubdkoqxfwcraftesgmbw && supabase db push`
- **Dashboard**: SQL Editor, colando o conteúdo do arquivo.
- **MCP/API**: `apply_migration` (foi como as ✅ acima foram aplicadas).

> As migrations ✅ foram aplicadas via MCP e depois **exportadas** para cá a
> partir de `supabase_migrations.schema_migrations` (fonte de verdade), para o
> schema ser reproduzível a partir do repositório (issue #5).
