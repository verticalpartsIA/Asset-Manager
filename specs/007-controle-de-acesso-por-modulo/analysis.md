# Análise — Spec 007 (Controle de Acesso por Módulo)

Auditoria cruzada de `spec.md`, `research.md`, `data-model.md`, `plan.md` e `tasks.md` contra a Constituição (`CLAUDE.md`), feita em 2026-12-05, antes do `/implement`. Correções aplicadas em 2026-12-05 por pedido do usuário.

## Resultado
- ❌ Violações da Constituição: **nenhuma**.
- ⚠️ Inconsistências: 7, todas corrigidas (tabela abaixo).
- Tarefas: de 44 para **46** (duas acrescentadas: T001 e T021).

## ✅ Pontos conformes
- Todas as tabelas novas têm RLS; nenhuma chave `service_role` no frontend.
- A regra de "pode?" fica em `public/js/domain/permissoes.js`, com testes em `tests/domain/` (§3, §5).
- Toda mudança de schema é migração nova; nenhuma migração aplicada é editada.
- Sem framework ou bundler novo; o módulo novo é carregado com `?v=` (guarda `tests/ui/cache-bust.test.mjs`).
- Os requisitos FR01 a FR13 têm tarefa; nenhuma tarefa aparece antes da sua dependência.
- Perfis (Administrador, Técnico, Usuário) declarados na spec e respeitados nas tarefas.
- Nomes e tipos do `data-model.md` coincidem com as tarefas.

## ⚠️ Inconsistências e correções aplicadas
| # | Inconsistência | Correção |
|---|---|---|
| 1 | FR14 e Regras de Negócio diziam que o Administrador podia conceder acima do padrão; o cabeçalho do `tasks.md` dizia que a confirmação estava pendente. | Decisão de Clarificação 5 (v1 só retira, confirmada em 2026-12-05); FR05, FR14 e Regras reescritos; cabeçalho do `tasks.md` atualizado; `plan.md` R1 marcado como confirmado. |
| 2 | FR02 e FR05 falavam em seletor de perfil-base editável, em conflito com a clarificação 2 (perfil vem do portal). | FR02 e FR05 reescritos: perfil exibido e não editável. |
| 3 | **Padrão do Usuário × leitura no servidor.** Várias tabelas são legíveis a qualquer autenticado; exigir `pode(...visualizar)` com padrão falso quebraria a sincronização do Usuário e contradiria o FR12. | Nova tarefa **T001** (inventário de leituras por perfil, antes da migração); `data-model.md` diz que `padrao_*` espelha o acesso efetivo atual; cada migração de RLS por módulo passou a exigir teste de que o Usuário lê e sincroniza como no inventário; acréscimo ao FR12. |
| 4 | Cenário 7 (Log do Sistema com antes e depois): a tela do Log só lê o `localStorage`; nenhuma tarefa exibia a tabela de auditoria. | Nova tarefa **T021**; acréscimo ao FR10. |
| 5 | Cenário 9 (Técnico com tudo marcado ainda não edita termo nem histórico de sistema) sem teste explícito. | Critério explícito nas tarefas de RLS de termos e histórico: a spec 006 não é afrouxada por `pode()`. |
| 6 | Validação de retiradas duplicada em JavaScript e em SQL, sem garantia de que não divergem. | Arquivo de casos compartilhado `tests/fixtures/permissoes-casos.json` nos testes de domínio e SQL. |
| 7 | Detalhes: `pode()` sem `STABLE`/`(select ...)`; cenário 6 impossível de cumprir; retenção da auditoria sem prazo. | `pode()` declarada `STABLE` e chamada com `(select ...)`; cenário 6 reescrito; retenção segue como pergunta aberta para o Jurídico (spec 008). |

## Pontos que continuam abertos (não bloqueiam o `/implement`)
- **Técnico no portal:** o nível ainda não existe; depende de alteração no portal, fora deste repositório.
- **Retenção da auditoria:** sem prazo definido.
- **Risco residual:** o portal remover o último Administrador (documentar no runbook).
- **Ações só de tela** (Exportar, Gerar etiqueta/QR, baixar PDF): impostas na tela, documentadas no runbook.

## Próximo passo
`/implement` começa quando o usuário pedir. Primeira entrega (A): T001 a T015 (inventário, migração de base, domínio e testes), com aplicação da migração em produção (T008) apenas com autorização explícita.
