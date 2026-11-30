# Pesquisa técnica — Spec 006

Fontes consultadas: o próprio repositório (migrations em `supabase/migrations/`,
`public/vp-integration.js`, `public/index.html`, `CLAUDE.md`) e as análises das
issues #54, #55, #56, #58. Nenhuma fonte externa foi necessária.

## R1. Por que a regra por perfil não vale hoje

`termos`, `assetHistory` e `notifications` vivem em `asset_manager.app_state`:
uma linha por coleção com um array JSONB inteiro. A RLS só decide sobre a
linha (a coleção toda). Evidências:

- `20261129135922_…escrita_por_colecao.sql`: staff (`is_staff()` = admin,
  técnico e suporte) grava qualquer coleção; qualquer autenticado grava
  `notifications`.
- `is_staff()` (`20260810150000_…rls_by_role.sql`) não distingue Administrador
  de Técnico; **não existe `is_admin()`**.
- Conclusão: "só admin edita/exclui" e "colaborador vê só os dele" exigem
  **tabela por registro** com RLS por linha. É o mesmo caminho já feito para
  chamados, comentários e artigos (Lote 6, `20261129170000_…`).

## R2. Padrão a reutilizar: coleções "promovidas"

`public/vp-integration.js` já tem o mecanismo `PROMOTED` (linhas ~527-536):
gravação por registro (`savePromoted`), `autoritativa` (o servidor manda),
`semPlanoB` (nunca cai no `app_state`), `novosComInsert`, e tolerância a
tabela ausente (`ehTabelaAusente` → segue local). Adicionar `termos`,
histórico e notificações a esse mecanismo **não exige** novo framework
(Constituição §2/§3: sem dependências de build novas) e permite publicar o
código **antes** da migration sem quebrar o app.

## R3. Termo assinado e imutabilidade

Já existe o gatilho `termo_assinatura_imutavel` em `termo_assinaturas`
(`20261129135851_…`), que bloqueia UPDATE/DELETE com `status = 'assinado'`.
A decisão 4 da clarificação (bloquear exclusão de termo assinado) é
consistente. O novo gatilho em `termos` precisa olhar **dois** sinais: o
status do próprio termo e a existência de assinatura `assinado` para ele,
porque o status do termo é atualizado pelo cliente depois da assinatura
(janela de corrida em que o termo ainda aparece como "enviado").

## R4. Histórico: reaproveitar `asset_history` ou criar tabela nova?

`asset_manager.asset_history` (estrutura inicial, nunca usada pelo app) tem
`asset_id uuid NOT NULL REFERENCES assets ON DELETE CASCADE`. Isso **destrói o
histórico quando o ativo é excluído** — o oposto do que o commit `927e94b`
("Mantém histórico e chamados na exclusão definitiva de ativo") garantiu.
Também usa `uuid` onde o app usa ids de texto (`H-…`, `AUTO-AL-…`).
**Decisão:** criar tabela nova, por registro, **sem FK** para o ativo
(mesmo critério de `ticket_comments`, que não tem FK de propósito). A tabela
antiga fica intocada (migrations aplicadas não são editadas — Constituição
§3).

## R5. Registros "virtuais" (`AUTO-AL-*`, `AUTO-TK-*`)

`gerarHistoricoAutomatico` (`index.html`) monta, a cada renderização,
registros a partir de alocações e chamados. Não existem no armazenamento,
então não podem ser editados nem excluídos. Decisão 7 (guardá-los):
**materializar** uma vez, com id determinístico (`AUTO-AL-<id>`), de forma
idempotente (`on conflict do nothing`), e parar de gerar os virtuais.

## R6. Notificações por usuário

Hoje `read` é um campo global na notificação. Para "lida/limpar por usuário"
é preciso estado por (notificação, usuário). Duas tabelas: a notificação em
si (compartilhada, com público-alvo) e as leituras por usuário.
Público-alvo: `equipe` (Administrador e Técnico, decisão 2) ou um usuário
específico (base para notificações pessoais futuras, fora do escopo).
Alertas de estoque resolvidos (item volta a Disponível) são removidos pela
equipe — precisa de DELETE para staff nessa tabela.

## R7. Validação de CPF e telefone no servidor

A tela já valida (`public/js/domain/documentos.js`). No banco, replicar em
funções SQL (`cpf_valido`, `telefone_br_valido`) usadas por um gatilho na
tabela de termos. **Só valida valores que mudaram** (`is distinct from old`)
para não bloquear a migração dos dados legados nem a edição de outros campos
de um termo antigo. A duplicação da regra (JS e SQL) é inevitável sem Edge
Function; a paridade é garantida por casos de teste espelhados (ver plano).
Decisão 6 (corrigir os antigos): uma visão lista os termos com CPF/telefone
inválidos para o Administrador corrigir; termos assinados ficam apenas
sinalizados (FR03 prevalece).

## R8. Armazenamento privado (decisão 5)

O Supabase Storage faz parte da stack autorizada (Constituição §2). Um bucket
privado com políticas em `storage.objects` baseadas no caminho
(`termos/<id_termo>/…`, `ativos/<uid>/…`) reaproveita as mesmas funções de
RLS. **Ponto aberto:** a cota do plano (espaço e tamanho máximo por arquivo)
precisa ser verificada no painel do projeto antes de ativar uploads grandes;
não há evidência disso no repositório. Nesta fase só se cria o bucket e as
políticas; migrar as fotos hoje em base64 dentro do JSON é trabalho das
issues #57/#61.

## R9. Retenção de 5 anos (decisão 8)

Excluídos ficam com `deleted_at` e `retain_until = deleted_at + 5 anos`.
Uma função de purga elimina registros vencidos e é agendada por `pg_cron`
**se a extensão existir**, igual ao padrão de `20261129135851_…`.
Termo assinado nunca é excluído (FR03), então nunca entra na purga.

## R10. "Excluir termo devolve os equipamentos" (decisão 3)

Hoje `cancelarTermo`/`reverterAlocacoesDoTermo` (`index.html`) e
`aplicarAtomicamente` (`public/js/domain/movimentacao.js`) fazem isso no
cliente, com desfazimento em caso de falha. Mantém-se a orquestração no
cliente (sem Edge Function, Constituição §2), reutilizando a função de
domínio existente; o termo só é marcado como excluído depois que a devolução
dos equipamentos termina com sucesso.

## Riscos

| Risco | Mitigação |
| --- | --- |
| Migração de dados do `app_state` perder registros | Cópia por SQL idempotente, **linha original do `app_state` preservada** como backup; contagem antes/depois no runbook |
| Código novo publicado antes da migration | Tabela ausente tolerada (`ehTabelaAusente`), segue local sem alarme |
| Migration aplicada antes do código | O código antigo continua gravando no `app_state`; as tabelas novas ficam sem uso até o deploy |
| Técnico perde acesso de que depende | Leitura de termos e escrita de histórico/notificações de equipe mantidas; só edição/exclusão ficam com o Administrador |
| Duplicação das regras de CPF/telefone (JS e SQL) divergir | Mesma tabela de casos nos testes de domínio e num teste SQL do runbook |
