# Plano técnico — Spec 007 (Controle de Acesso por Módulo)

Base: `spec.md` (com "Decisões de Clarificação"), `research.md` e `data-model.md` desta pasta. Stack: HTML + JavaScript vanilla, Supabase, deploy estático (Constituição §2); nenhuma dependência nova.

## 1. Decisões e a regra que as justifica
| # | Decisão | Justificativa |
|---|---|---|
| D1 | Perfil-base vem do portal, reaproveitando `is_staff()`/`is_admin()` e `levelToRole`; nada muda no portal dentro deste repositório. | Clarificação 2; migrações aplicadas não são editadas (§3). |
| D2 | **v1: exceções só retiram** ações abaixo do padrão do perfil-base; conceder acima do padrão fica fora da v1. | Spec 006 e LGPD: permissão não amplia acesso a dado protegido (spec 007, Regras de Negócio). Ver risco R1. |
| D3 | Auditoria em tabela própria, imutável, escrita só pela função do servidor. | `addLog` é `localStorage` limitado a 100 entradas (pesquisa R4); RLS obrigatório (§3). |
| D4 | Imposição por ação **acrescenta** `pode(...)` às políticas existentes, módulo a módulo, em migrações separadas. | §3: RLS sempre ativo; risco menor que reescrever políticas. |
| D5 | Regra de "pode?" em `public/js/domain/permissoes.js` (pura, testada); `index.html` só consulta. | §3 (lógica fora de handlers de UI) e §5 (teste em `tests/domain/`). |
| D6 | Ações só do navegador (Exportar, Gerar etiqueta/QR, baixar PDF) são impostas na tela; leitura e escrita são impostas no servidor. | Pesquisa R6; deve constar no runbook. |
| D7 | Anti-bloqueio é estrutural: Administrador não é editável e ninguém edita a si mesmo. | Papel de Administrador vem do portal (pesquisa R1). |

## 2. Entregas em fases (cada fase é um PR; só a Fase 3 toca produção com impacto no acesso)
**Fase 1 — Base e painel (sem mudar o que ninguém acessa)**
0. **Inventário de leituras por perfil** (`inventario-leituras.md`): o que Administrador, Técnico e Usuário leem e gravam hoje no servidor e na carga do cliente; os padrões do catálogo espelham esse resultado.
1. Migração `…_asset_manager_acesso_base.sql`: tabelas T1–T3, funções F1 (`perfil_base`, `pode`, `minhas_permissoes`, `acesso_listar_pessoas`, `acesso_definir`), seeds do catálogo, `revoke` de `anon`/`public`, RLS das três tabelas.
2. `public/js/domain/permissoes.js` (puro): constante `MODULOS` (ações e rótulos), `padraoDoPerfil(perfil)`, `acoesEfetivas(perfil, retiradas)`, `temAcao(efetivas, chave)`, `modulosVisiveis(efetivas)`, `resumoGrupo(efetivas, modulo)` (x/y e estado marcado/parcial/vazio), `normalizarRetiradas(perfil, marcadas)` (Visualizar retirado retira o módulo; recusa ação fora do perfil), `diffRetiradas(antes, depois)`.
3. `tests/domain/permissoes.test.mjs` + teste que compara o catálogo do módulo com o seed da migração.
4. `public/vp-integration.js`: `VP.permissoes.carregar()` (RPC `minhas_permissoes`), `VP.acesso.listarPessoas()`, `VP.acesso.salvar(alvo, retiradas)` (RPC `acesso_definir`), `VP.acesso.auditoria()`.
5. `public/index.html`: nova seção **Configurações → Controle de Acesso** (somente Administrador; lista com busca, painel por pessoa com cartões por módulo, caixa de grupo, contador x/y, estado parcial, nota de Administrador com caixas bloqueadas, perfil-base exibido e não editável, botão Salvar com confirmação). Tag `<script>` do novo módulo com `?v=` (teste de cache-bust).
6. `supabase/tests/spec-007-rls.test.sql` (local) e gerador do teste de comportamento em produção com rollback (mesmo padrão da spec 006).

**Fase 2 — Efeito na tela (menu e botões)**
1. Ao entrar, carregar as ações efetivas; menu `nav-*` e `showPage()` passam a usar `temAcao(..., '<modulo>.visualizar')`, mantendo o comportamento atual quando nada foi retirado.
2. Botões (cadastrar, editar, descartar, criar/encerrar alocação, gerar termo, atender chamado, criar/executar checklist, exportar, etiqueta) passam a consultar `temAcao`, em lote por módulo, substituindo as verificações por papel de forma incremental.
3. Página "Sem permissão" para acesso direto por endereço a módulo sem Visualizar.

**Fase 3 — Imposição no servidor (uma migração por módulo, cada uma com autorização explícita antes de aplicar em produção)**
Ordem sugerida (do menor para o maior risco): checklists → historico → alocacoes → estoque → ativos → termos → suporte → log. Cada migração: acrescenta `pode(...)` às políticas listadas em `data-model.md`, vem com teste local de RLS (Técnico com a ação retirada é recusado; sem exceção, comportamento idêntico ao anterior) e roteiro de validação com os perfis.

**Fase 4 — Fechamento:** runbook em `supabase/README.md` (migrações, limite D6, risco do portal), advisor de segurança, `npm test`, nota nas issues #59 e #54–#58 quando aplicável.

## 3. Arquivos
| Arquivo | Ação |
|---|---|
| `supabase/migrations/…_asset_manager_acesso_base.sql` | novo |
| `supabase/migrations/…_asset_manager_acesso_rls_<modulo>.sql` (8) | novos, Fase 3 |
| `public/js/domain/permissoes.js` | novo |
| `tests/domain/permissoes.test.mjs` | novo |
| `tests/sync/vp-integration.test.mjs` | ampliar (carregamento e salvamento via RPC) |
| `public/vp-integration.js` | ampliar (`VP.permissoes`, `VP.acesso`) |
| `public/index.html` | seção Controle de Acesso; menu, `showPage` e botões por `temAcao`; script com `?v=` |
| `supabase/tests/spec-007-rls.test.sql`, gerador de teste em produção | novos |
| `supabase/README.md` | tabela de migrações e runbook |

## 4. Fluxo de dados
1. Login → `VP.session` (papel pelo nível do portal, como hoje) → `VP.permissoes.carregar()` chama `minhas_permissoes()` → conjunto efetivo em memória.
2. Tela consulta `temAcao`. Escritas vão ao banco; a RLS (`pode`) decide de novo, independente da tela.
3. Administrador abre Controle de Acesso → `acesso_listar_pessoas()` → marca/desmarca → `acesso_definir()` (valida, grava exceções e auditoria na mesma transação) → toast de confirmação. A pessoa afetada vê a mudança no próximo carregamento; o servidor já aplica na hora (decisão 4).

## 5. Perfis (Constituição §4)
Administrador: tudo, inclusive Controle de Acesso e Log. Técnico: padrão atual, restringível pelo Administrador. Usuário: padrão atual (Meus dispositivos, chamados, ciência de checklists e termos próprios), não ampliável na v1.

## 6. Riscos e pontos para o `/analyze`
- **R1 — Conceder acima do padrão fica de fora (D2). Confirmado pelo usuário em 2026-12-05: v1 só retira.** O caso de uso principal (Técnico só consulta) funciona com retirada. Conceder acima do padrão exigiria nova especificação (políticas com `OR` e revisão de LGPD).
- **R2 — Técnico não existe no portal.** Até o portal criar o nível, só Administrador e Usuário existem na prática; a tela de acessos funciona, mas só haverá o que restringir quando houver Técnicos. Dependência fora deste repositório.
- **R3 — Último administrador removido no portal.** Fora do controle deste sistema; runbook.
- **R4 — Ações só de tela (D6).** Exportar, etiqueta e PDF podem ser burladas por quem já lê os dados; documentar.
- **R5 — Coleções legadas no `app_state`** (estoque em `supplies`) exigem tratar a política por coleção na migração de estoque.
- **R6 — Volume de verificações por papel no `index.html`** (~30 pontos): migrar em lotes, sempre com teste de regressão por perfil.
- **Spec 006:** as proteções (termo assinado imutável, exclusão lógica, retenção de 5 anos, histórico de sistema só do Administrador) não mudam e nunca são afrouxadas por `pode()`.
- **Pergunta aberta:** retenção da tabela de auditoria (sem prazo definido; alinhar com o Jurídico).
