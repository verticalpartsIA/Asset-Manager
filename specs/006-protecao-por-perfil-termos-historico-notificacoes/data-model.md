# Modelo de dados — Spec 006

Schema `asset_manager`. Todas as mudanças entram como **migrations novas**
(Constituição §3); nenhuma migration aplicada é editada. Todas as tabelas
novas: RLS ativo, `revoke all … from public, anon`, `grant … to authenticated`,
`grant all … to service_role`, gatilho `set_updated_at` (padrão de
`20261129170000_…`).

## Funções auxiliares (migration 1)

| Função | Tipo | Regra |
| --- | --- | --- |
| `is_admin()` | `stable`, `security definer`, `search_path=''` | `coalesce(public.profiles.level,'') ~* 'admin'` para `auth.uid()` (irmã de `is_staff()`) |
| `cpf_valido(text)` | `immutable` | 11 dígitos, não repetidos, dois dígitos verificadores corretos |
| `telefone_br_valido(text)` | `immutable` | 10 ou 11 dígitos (aceita `+55`), DDD existente, celular começa com 9 |

`revoke execute … from public, anon; grant execute … to authenticated`.

## Tabela `termos` (migration 2)

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `text` PK | formato atual `T<aammdd>-<8 hex>` |
| `colaborador_id` | `uuid` | profile do colaborador (`uuidOuNull`), base da visibilidade |
| `status` | `text` | rascunho, enviado, assinado, cancelado… (máquina de `termos.js`) |
| `details` | `jsonb not null` | objeto do termo como o app usa hoje |
| `deleted_at` / `deleted_by` / `delete_reason` | `timestamptz` / `uuid` / `text` | exclusão lógica (FR02) |
| `retain_until` | `timestamptz` | `deleted_at + 5 anos` (FR12) |
| `created_at` / `updated_at` | `timestamptz` | padrão |

**Índices:** `(colaborador_id)`, `(status)`, parcial `(retain_until) where deleted_at is not null`.

**Gatilho `termos_protege`** (`before update or delete`):
1. `delete` físico → erro (`revoke delete` também), **exceto** quando chamado por `purgar_excluidos()`: a função define `set_config('asset_manager.purga','on', true)` (local à transação) e o gatilho só libera o DELETE se essa variável está ligada **e** `old.deleted_at is not null and old.retain_until < now()` e o termo não é assinado.
2. Se `old.status = 'assinado'` **ou** existe `termo_assinaturas` com `status='assinado'` para o termo → qualquer `update` falha (`42501`), inclusive marcar exclusão (FR03). Única exceção: preencher `colaborador_id` quando ele estava nulo (vínculo administrativo de termo legado; não altera nenhum dado assinado).
   - **Edição só de rascunho (decisão A4):** a regra "somente termo em rascunho é editável" fica no domínio (`podeEditarTermo`) e na interface. O banco **não** a impõe por coluna, porque as transições de status (rascunho→enviado→assinado) também são `update` de `details` feitos por Administrador; o banco garante apenas Administrador-somente e a imutabilidade do assinado.
3. Exclusão lógica exige `delete_reason` não vazio, preenche `deleted_by = auth.uid()`, `deleted_at = now()`, `retain_until`.
4. Valida `details->>'colaborador_documento'` com `cpf_valido` e `details->>'colaborador_telefone'` com `telefone_br_valido` **apenas se o valor mudou** e não é vazio (FR08).

**RLS**

| Operação | Política |
| --- | --- |
| select | `is_admin()` (vê tudo, inclusive excluídos) **ou** `is_staff() and deleted_at is null` (Técnico, leitura como hoje) **ou** `colaborador_id = auth.uid() and deleted_at is null` (FR04) |
| insert | `is_admin()` |
| update | `is_admin()` (using e with check) |
| delete | nenhuma (sem política + `revoke delete`) |

**Visão `termos_dados_invalidos`** (`security_invoker`): termos cujo CPF ou
telefone falham nas funções, com flag `assinado` (para sinalizar os imutáveis).
Só o Administrador a enxerga (herda a RLS de `termos`).

**Migração de dados:** `insert … select` de `app_state` (`collection='termos'`,
`jsonb_array_elements(data)`) com `on conflict (id) do nothing`. A linha de
`app_state` **não é apagada** (backup). Registro cujo `colaborador_id` não é
UUID válido tenta vincular por e-mail (`details->>'colaborador_email'` igual a
`public.profiles.email`, sem diferenciar maiúsculas). O que ainda ficar sem
vínculo entra com `colaborador_id null` (visível só à equipe, **o dono não o
vê**) e é listado no runbook; o Administrador vincula o colaborador pela tela
de correção (T031), e o vínculo é permitido também em termo assinado **somente
se `colaborador_id` estava nulo** (único campo que o gatilho libera nesse caso,
sem tocar no conteúdo assinado).

## Tabela `asset_history_entries` (migration 3)

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `text` PK | ids atuais (`H-…`) e determinísticos para materializados (`AUTO-AL-<id>`, `AUTO-TK-<id>`) |
| `asset_uid` | `text not null` | **sem FK** (histórico sobrevive à exclusão do ativo) |
| `origem` | `text` | `sistema` ou `manual` |
| `termo_id` | `text` | liga ao termo, quando houver |
| `details` | `jsonb not null` | registro como o app usa hoje |
| `edited_at` / `edited_by` | `timestamptz` / `uuid` | selo "Editado" (FR05) |
| `versions` | `jsonb not null default '[]'` | versões anteriores (antes/depois) |
| `deleted_at` / `deleted_by` / `delete_reason` / `retain_until` | idem termos | exclusão lógica e retenção |
| `created_at` / `updated_at` | `timestamptz` | padrão |

**Índices:** `(asset_uid)`, `(termo_id)`.

**Gatilho `historico_protege`** (`before update or delete`):
1. `delete` físico → erro, **exceto** pela purga (mesma variável local `asset_manager.purga` e condição de excluído e vencido do termo).
2. Quem não é `is_admin()` não pode alterar nada (inclusive via API direta).
3. Para o Administrador, só podem mudar `details->>'parecer'`/fotos permitidas, `edited_*`, `versions`, `deleted_*`; mudança em campos estruturais (`asset_uid`, `origem`, `termo_id`, tipo de evento, datas, responsáveis em `details`) → erro. Antes de aplicar, empilha o estado anterior em `versions`.
4. Exclusão lógica exige `delete_reason`; é bloqueada se `termo_id` aponta para termo assinado, e bloqueada para o registro da alocação vigente (decisão do usuário em 2026-11-29: bloquear).

**RLS**

| Operação | Política |
| --- | --- |
| select | `is_staff()` **ou** `deleted_at is null` e existe alocação vigente do ativo para `auth.uid()` (via `allocations`+`assets.uid`, mesmo critério de `am_assets_read_staff_or_holder`) |
| insert | `is_staff()` |
| update | `is_admin()` |
| delete | nenhuma |

**Migração de dados:** `app_state` (`collection='assetHistory'`) → tabela,
idempotente. Materialização dos virtuais feita pelo cliente (staff) uma vez
(ver plan), com `insert … on conflict do nothing`.

## Tabelas `notificacoes` e `notificacao_leituras` (migration 4)

`notificacoes`

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `text` PK | ids atuais (`N-…`) |
| `tipo` | `text` | `estoque`, `checklist`, `sla`… |
| `audience` | `text not null` | `equipe` (só Administrador e Técnico), `todos` (qualquer autenticado, como hoje) ou `usuario` (um usuário específico) |
| `user_id` | `uuid` | obrigatório quando `audience='usuario'` (check) |
| `details` | `jsonb not null` | título, mensagem, nível, página, `item_id`, `status_estoque` |
| `created_at` / `updated_at` | `timestamptz` | padrão |

`notificacao_leituras` — PK `(notificacao_id, user_id)`; `lida_em timestamptz`,
`limpa_em timestamptz`. FK para `notificacoes` com `on delete cascade`.

**RLS**

| Tabela | select | insert | update | delete |
| --- | --- | --- | --- | --- |
| `notificacoes` | `audience='todos'` **ou** (`is_staff()` e `audience='equipe'`) **ou** `user_id = auth.uid()` | `is_staff()` **ou** (`audience='todos'` e `tipo = any('{checklist}')`, para o colaborador que dá ciência) **ou** (`audience='usuario'` e `user_id = auth.uid()`) | `is_staff()` | `is_staff()` e `audience in ('equipe','todos')` (limpar alertas resolvidos) |
| `notificacao_leituras` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` |

O Usuário comum **nunca** lê `audience='equipe'` (FR06); notificações `audience='todos'` seguem visíveis a ele como hoje. "Marcar lidas" e
"Limpar" gravam em `notificacao_leituras` do próprio usuário (FR07).

**Migração:** `app_state` (`collection='notifications'`) → `notificacoes`:
`audience='equipe'` apenas para `tipo='estoque'` (decisão A3); todos os demais
tipos (`checklist`, `sla`…) viram `audience='todos'`, preservando o que cada
perfil vê hoje (FR09). O estado `read` antigo vira `notificacao_leituras`
do usuário que o marcou **não é recuperável** (era global): todas migram como
não lidas para cada usuário. Documentar no runbook.

## Storage (migration 5)

Bucket **privado** `am-anexos`. Caminhos: `termos/<id_termo>/<arquivo>` e
`ativos/<uid>/<arquivo>`. Políticas em `storage.objects`:

| Operação | Política |
| --- | --- |
| select | `is_staff()` **ou** (`termos/` e o `colaborador_id` do termo = `auth.uid()`) |
| insert | `is_staff()` |
| update/delete | `is_admin()`, e nunca sob `termos/<id>` de termo assinado |

Limite de tamanho por arquivo e tipos MIME (JPG/PNG/WEBP/PDF) definidos no
bucket; valores finais dependem da cota (ver research R8).

## Retenção (migration 6)

`asset_manager.purgar_excluidos()` (`security definer`): apaga fisicamente
registros de `termos` e `asset_history_entries` com `retain_until < now()` e
nunca termos assinados. Liga `asset_manager.purga` (local à transação) antes de deletar, para passar pelos gatilhos. Agendada por `pg_cron` quando a extensão existe.

## `app_state` após a migração

- `termos`, `assetHistory`, `notifications` deixam de ser lidas/escritas pelo
  cliente; a linha antiga permanece como backup.
- `am_state_insert/update` perdem `notifications` da lista aberta; leitura das
  três coleções restrita a `is_admin()` (backup).
