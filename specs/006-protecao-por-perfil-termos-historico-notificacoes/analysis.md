# Análise — Spec 006: Proteção por perfil de termos, histórico e notificações

Data: 2026-11-29. Escopo: `spec.md`, `research.md`, `data-model.md`, `plan.md`
e `tasks.md` cruzados com a Constituição (`CLAUDE.md`).

**Resultado:** nenhuma violação da Constituição. 4 inconsistências altas e 5
médias no plano, que bloqueiam o `/implement` até serem corrigidas.

## ✅ Conformes

1. **RLS:** toda tabela nova tem RLS; a `service_role` não aparece no frontend (§3).
2. **Migrations:** são novas e com timestamp; nenhuma migration aplicada é editada (§3, §7).
3. **Regras de negócio** ficam em `public/js/domain/` com testes; não há dependência de stack nova (o Storage é parte da stack autorizada) (§2, §3, §5).
4. **Cobertura:** FR01 a FR12 têm tarefa, exceto a edição de termo (A4). Nomes de campos (`colaborador_documento`, `colaborador_telefone`, `asset_uid`, `deleted_*`, `retain_until`) e dependências entre tarefas são consistentes.
5. **Perfis** (Administrador, Técnico, Usuário) estão declarados na spec e respeitados nas tarefas de interface (§4).

## ⚠️ Inconsistências altas

| ID | Problema | Onde | Correção proposta |
| --- | --- | --- | --- |
| A1 | **Purga impossível.** Os gatilhos de `termos` e do histórico proíbem DELETE físico, mas a função de purga precisa deletar. | `data-model.md` (termos, item 1; histórico, item 1), T002, T003, T006 | O gatilho libera o DELETE só para registros excluídos e vencidos, quando chamado pela função de purga (ex.: variável de sessão local definida dentro dela). |
| A2 | **Colaborador não consegue notificar.** O INSERT em `notificacoes` só vale para staff ou para o próprio usuário; hoje o colaborador cria notificações de equipe (ex.: "Checklist totalmente assinado", `index.html:5750`). | `data-model.md` (RLS de `notificacoes`), T004 | Permitir INSERT autenticado em tipos específicos (ex.: `checklist`), mantendo o resto só para staff. |
| A3 | **FR09 violada na migração.** Tudo migra como `audience='equipe'`; o Usuário deixaria de ver notificações que vê hoje (checklist, SLA). | `data-model.md` (migração de notificações), T004 | **Decisão do usuário:** (a) só `estoque` é de equipe e os demais tipos continuam visíveis a todos; ou (b) público definido por tipo. |
| A4 | **Editar termo não tem tarefa.** A spec FR01 e a issue #54 pedem "editar", mas nenhuma tarefa cria o fluxo, define status e campos editáveis, nem grava Log com antes e depois. | `spec.md` FR01 e Regras de Negócio, T009, T022 | **Decisão do usuário:** (a) editar só rascunho; ou (b) rascunho e enviado, com o link atual invalidado ao editar um enviado. Depois, nova tarefa de interface e de domínio. |

## ⚠️ Inconsistências médias

| ID | Problema | Onde | Correção proposta |
| --- | --- | --- | --- |
| M1 | Devolver os equipamentos antes de marcar o termo como excluído deixa o estado inconsistente se a gravação do termo falhar (permissão ou rede). | T022 | Definir compensação: desfazer a devolução se a marcação falhar. |
| M2 | Materialização concorrente: o INSERT em lote falha inteiro com duplicados. | T026 | Usar gravação que ignora duplicados (`upsert` com `ignoreDuplicates`). |
| M3 | Ordem em T033: o cliente que ainda lê as coleções antigas quebra quando a M7 for aplicada. | T033 | Publicar o cliente sem as coleções antigas **antes** de aplicar a M7. |
| M4 | Textos desatualizados, já respondidos mas ainda pendentes. | `data-model.md` (histórico, item 4), `plan.md` ("Pré-requisito aberto"), `spec.md` FR10 ("Condicionado à aprovação") | Atualizar para as decisões de 2026-11-29. |
| M5 | Termos antigos sem identificador de colaborador válido entram com `colaborador_id` nulo e ficam invisíveis ao dono (FR04 e FR09). | `data-model.md` (migração de `termos`), T030, T029b | T030 lista esses termos; T029b permite vincular o colaborador. |

## Menor

- T029b está fora da sequência de numeração; renumerar T030 em diante.

## Decisões pendentes do usuário

1. **A3:** (a) só `estoque` é de equipe e os demais tipos continuam visíveis a todos; ou (b) público definido por tipo.
2. **A4:** (a) editar só termo em rascunho; ou (b) rascunho e enviado, com invalidação do link.

## Situação

- Correções ainda **não aplicadas** nos arquivos da spec.
- `/implement` **não** foi iniciado; a decisão de avançar é do usuário.
