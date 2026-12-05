# Modelo de dados — Spec 007

Schema `asset_manager`. Todas as tabelas novas com RLS ativo (Constituição §3). Nomes de arquivos de migração seguem `timestamp + descrição`; os timestamps definitivos são atribuídos na implementação.

## Ideia central
O acesso de cada pessoa = **perfil-base** (lido do portal) + **exceções** guardadas aqui.
- Sem exceção gravada, vale o padrão do perfil-base, que é **igual ao acesso de hoje** (FR12): ninguém perde acesso no lançamento e nenhum dado precisa ser migrado.
- Administrador: sempre tudo; nada é gravado para ele.

## T1. `acesso_acoes` — catálogo (somente leitura para o cliente)
| Coluna | Tipo | Observação |
|---|---|---|
| chave | text PK | formato `modulo.acao`, ex.: `ativos.editar` |
| modulo | text not null | `dashboard`, `relatorios`, `ativos`, `estoque`, `colaboradores`, `alocacoes`, `termos`, `suporte`, `historico`, `checklists`, `log` |
| acao | text not null | `visualizar`, `editar`, ... |
| rotulo | text not null | texto do painel |
| ordem | int not null | ordenação |
| padrao_tecnico | boolean not null | o Técnico tem esta ação por padrão? |
| padrao_usuario | boolean not null | o Usuário tem esta ação por padrão? |

Semeada pela migração com as ações do FR03. `padrao_*` espelha o acesso **efetivo atual no servidor e na carga do cliente**, levantado no inventário de leituras por perfil (tarefa T001) antes de gravar o seed; não é só o que a tela mostra, porque hoje várias tabelas são legíveis a qualquer autenticado e tirar essa leitura quebraria a sincronização do Usuário (FR12).
**RLS:** leitura para `authenticated`; sem escrita pelo cliente.
O mesmo catálogo existe como constante em `public/js/domain/permissoes.js`; um teste compara as duas listas (lendo o arquivo da migração) para não divergirem.

## T2. `acesso_excecoes` — exceções por pessoa
| Coluna | Tipo | Observação |
|---|---|---|
| user_id | uuid not null | pessoa (id do perfil do portal) |
| acao | text not null | FK → `acesso_acoes.chave` |
| concedida | boolean not null | `false` = retira; `true` = concede |
| alterado_por | uuid not null | quem salvou |
| alterado_em | timestamptz not null default now() | |
PK `(user_id, acao)`.
**RLS:** SELECT: a própria pessoa lê as suas linhas; Administrador lê todas. INSERT/UPDATE/DELETE: **nenhuma política direta** — só a função `acesso_definir` (T4) escreve (revogar DML de `authenticated`).
**Decisão D2 (v1):** exceções só **retiram** ações abaixo do padrão do perfil. Conceder ação acima do padrão (ex.: Usuário editar ativos) fica fora da v1 (ver `plan.md`, riscos). A função recusa `concedida = true` para ação que o perfil-base não tem.

## T3. `acesso_auditoria` — trilha de alterações
| Coluna | Tipo | Observação |
|---|---|---|
| id | bigint generated always as identity PK | |
| alterado_em | timestamptz not null default now() | |
| autor_id | uuid not null | quem alterou |
| alvo_id | uuid not null | para quem |
| antes | jsonb not null | conjunto de ações retiradas antes |
| depois | jsonb not null | conjunto depois |
**RLS:** SELECT só Administrador. Sem INSERT/UPDATE/DELETE pelo cliente (somente a função); `revoke update, delete` de todos os papéis para ser imutável. Retenção: indeterminada nesta versão (a decidir com o Jurídico, ver spec 008).

## F1. Funções (todas `SECURITY DEFINER`, `search_path = ''`, `revoke execute from public, anon`; `grant execute to authenticated` só onde indicado)
- `perfil_base() → text` (`'admin' | 'tecnico' | 'usuario'`): deriva de `public.profiles.level` com a mesma regra de `is_staff()`/`is_admin()`; grant a `authenticated`.
- `pode(p_acao text) → boolean` (**`STABLE`**): admin → true; senão, padrão do perfil-base (`acesso_acoes.padrao_*`) **e** não existe exceção `concedida = false` para o usuário logado; ação inexistente → false. Nas políticas RLS é sempre chamada como `(select asset_manager.pode('ativos.editar'))`, para o planejador avaliá-la uma vez por consulta. grant a `authenticated`.
- `minhas_permissoes() → text[]`: lista de ações efetivas do usuário logado (para o menu e botões do cliente). grant a `authenticated`.
- `acesso_listar_pessoas() → table(user_id, nome, email, departamento, nivel, perfil_base, ativo, retiradas text[])`: só Administrador (`raise exception` com código `42501` caso contrário).
- `acesso_definir(p_alvo uuid, p_retiradas text[]) → void`: só Administrador. Valida: alvo existe e está ativo; alvo **não** é Administrador (FR06) e **não** é o próprio autor (FR11); todas as chaves existem em `acesso_acoes` e pertencem ao perfil-base do alvo (D2); "Visualizar" retirado implica retirar todas as ações do módulo (regra de negócio). Substitui as exceções do alvo na mesma transação e grava uma linha em `acesso_auditoria` (antes/depois). Se nada mudou, não grava.
- **Trava do último Administrador (FR11):** como Administrador é definido no portal e este sistema não altera esse papel, a operação "rebaixar o último administrador" não existe aqui; `acesso_definir` recusa qualquer alvo Administrador. Risco residual: o portal remover o último administrador; fica documentado no runbook (ação do portal, fora deste repositório).

## RLS dos módulos (fase de imposição)
Regra: em cada política existente de escrita, acrescentar `and (select asset_manager.pode('<modulo>.<acao>'))`; nas de leitura de módulo, `and (select asset_manager.pode('<modulo>.visualizar'))`. As políticas atuais (staff, titular, spec 006) **não são removidas**, apenas restringidas.

| Módulo | Tabelas / coleções | Ações impostas no servidor |
|---|---|---|
| ativos | `assets`, `asset_types`, `asset_sequences` | visualizar (SELECT), cadastrar (INSERT), editar e alterar status (UPDATE), descartar (UPDATE de status descartado; DELETE) |
| estoque | `stock_items`, `stock_usage` (e coleção `supplies` do `app_state`) | visualizar, editar |
| colaboradores | `employees` | visualizar (a escrita já é só sincronização do portal) |
| alocacoes | `allocations` | visualizar, criar (INSERT), encerrar (UPDATE) |
| termos | `termos`, `termo_assinaturas` | visualizar, gerar (INSERT), assinar/baixar: só tela (ver R6) |
| suporte | `support_tickets`, `support_ticket_comments`, `support_articles`, `support_tickets_trash` | visualizar, atender (UPDATE) |
| historico | `asset_history_entries` | visualizar |
| checklists | `checklists`, `checklist_items`, `checklist_signatures` | visualizar, criar, executar |
| log | `acesso_auditoria`, `system_logs` | visualizar |
| configuracoes / acessos | `acesso_*`, tipos de ativo | só Administrador (`is_admin()`), não configurável |

Dashboard e Relatórios derivam dos dados dos outros módulos: "Visualizar" aplica-se à tela; **Exportar** é imposto só na tela (R6).

## Estado inicial (FR12)
Nenhuma linha em `acesso_excecoes` → todos continuam com o padrão do perfil-base, idêntico ao de hoje. A migração só cria catálogo, tabelas e funções; **não altera políticas existentes** (isso é a fase de imposição, em migrações separadas por módulo).
