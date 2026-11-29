# Especificação: Proteção por Perfil de Termos, Histórico e Notificações

Referências: issues [#54](https://github.com/verticalpartsIA/Asset-Manager/issues/54),
[#55](https://github.com/verticalpartsIA/Asset-Manager/issues/55),
[#56](https://github.com/verticalpartsIA/Asset-Manager/issues/56) e
[#58](https://github.com/verticalpartsIA/Asset-Manager/issues/58); prepara
também o terreno de #57 e #61 (fotos e PDFs guardados de forma durável).

## Contexto e Objetivo

Hoje as regras de quem pode ver, editar ou excluir termos de
responsabilidade, registros do Histórico de Ativos e notificações são
aplicadas apenas pelas telas. Quem consegue falar diretamente com o sistema
(por exemplo, um Técnico) pode contornar essas regras: editar ou apagar
termos e histórico, ver notificações de gestão e gravar CPF e telefone
inválidos. Além disso, "lida" e "Limpar" nas notificações afetam todos os
usuários, e não há como um colaborador consultar apenas os próprios termos.

Esta funcionalidade faz com que as regras por perfil valham em qualquer
caminho de acesso, não só na tela, sem perder nenhum registro já existente.

## Requisitos Funcionais (FR)

- [FR01]: Somente o Administrador pode editar ou excluir termos de
  responsabilidade. Técnico e Usuário não veem os botões e, mesmo tentando
  por outro caminho, a ação é recusada com mensagem clara.
- [FR13]: Somente termo em rascunho pode ser editado, e apenas pelo
  Administrador; termo enviado ou assinado não é editável (Clarificação 9).
  Toda edição grava no Log do Sistema o antes e o depois.
- [FR02]: Excluir um termo exige confirmação e motivo; fica registrado quem
  excluiu, quando e por quê, no Log do Sistema e no Histórico do ativo. A
  exclusão é lógica: o termo deixa de aparecer nas listas comuns, mas o
  rastro permanece consultável pelo Administrador.
- [FR03]: Termo já assinado nunca tem a assinatura, o conteúdo assinado ou o
  comprovante alterados ou apagados, e não pode ser excluído, nem pelo
  Administrador (Clarificação 4).
- [FR04]: O Usuário (colaborador) enxerga apenas os termos em que consta
  como responsável, inclusive no PDF e ao abrir um link direto; nunca os de
  outra pessoa.
- [FR05]: Somente o Administrador edita o parecer e as fotos, ou exclui
  (logicamente, com motivo obrigatório), registros do Histórico de Ativos
  gerados pelo sistema. Campos estruturais (ativo, tipo de evento, datas,
  responsáveis) nunca são editáveis. Registros editados exibem o selo
  "Editado" com autor e data, e as versões anteriores ficam preservadas.
- [FR06]: Notificações de gestão (como estoque baixo e esgotado) são
  entregues somente à equipe (Administrador e Técnico), no painel e no
  contador do sino; o Usuário não as recebe. Os demais tipos de notificação
  (checklist, SLA…) continuam visíveis a todos, como hoje (Clarificação 10).
- [FR07]: "Lida", "Marcar todas como lidas" e "Limpar" valem por usuário:
  o que uma pessoa marca ou limpa não altera o que as outras veem.
- [FR08]: CPF e telefone informados no termo são validados também fora da
  tela: um CPF com dígitos verificadores inválidos ou telefone inexistente é
  recusado com mensagem de erro, mesmo que a tela tenha sido contornada.
- [FR11]: Registros do Histórico hoje montados na hora (a partir de
  alocações e chamados) passam a ser guardados como registros reais, para
  que possam ser editados conforme FR05.
- [FR12]: Termos e registros de histórico excluídos são mantidos por 5 anos
  e só o Administrador os consulta; depois disso podem ser eliminados.
- [FR09]: Nenhum termo, registro de histórico ou notificação existente é
  perdido, alterado de significado ou deixa de aparecer para quem já podia
  vê-lo depois da mudança.
- [FR10]: Fotos e documentos (PDF) associados a termos e a ativos podem ser
  guardados de forma privada e durável, acessíveis apenas a quem tem
  permissão sobre o registro correspondente. *(Aprovado na Clarificação 5.)*

## Regras de Negócio

- A regra de perfil prevalece sobre qualquer tela: se a tela mostra um botão
  que o perfil não pode usar, a ação ainda assim é recusada.
- Administrador: acesso total. Técnico: continua com ativos, estoque,
  suporte, histórico (somente leitura sobre o que é do Administrador),
  checklists e base de conhecimento. Usuário: apenas o que é seu.
- Toda edição, exclusão ou recusa por falta de permissão em termos e
  histórico é registrada no Log do Sistema, com antes e depois quando houver
  edição.
- Exclusão lógica nunca desaloca ou realoca equipamentos sozinha; o efeito
  sobre alocações é uma decisão explícita (ver Pontos a Esclarecer).
- Excluir registro de histórico que pertence ao rastro de um termo assinado
  é bloqueado.
- Alertas de estoque não se repetem para o mesmo item e evento.

## Perfis de Acesso Afetados

| Perfil | Termos | Histórico (sistema) | Notificações de gestão |
| --- | --- | --- | --- |
| Administrador | Ver, editar (só rascunho), excluir (logicamente), consultar excluídos | Editar parecer/fotos, excluir (logicamente) | Ver, marcar lidas, limpar (por usuário) |
| Técnico | Sem edição/exclusão; leitura como hoje | Somente leitura | Recebe alertas de estoque (ver, marcar lidas, limpar por usuário) |
| Usuário | Vê apenas os próprios | Vê o histórico dos seus dispositivos | Não recebe notificações de gestão |

## Fora do Escopo (Out of Scope)

- Novos modelos de termo CLT/PJ, PDF oficial com cabeçalho, assinatura
  digital com hash e co-responsabilidade (issues #61 e #62).
- Controle de acesso configurável por módulo e por usuário (issue #59,
  parte B).
- QR Code público e etiquetas (issue #60).
- Cadastro de fotos no ativo, usuário anterior/novo e busca por dispositivo
  (issue #57), exceto a base de armazenamento descrita em FR10.
- Notificações pessoais para o colaborador (termo pendente, checklist,
  chamado).
- Alterar o que cada perfil vê nas telas além do descrito acima.

## Cenários de Aceitação

- Dado que sou Técnico, Quando tento excluir um termo (pela tela ou
  diretamente), Então a ação é recusada com mensagem clara e nada muda.
- Dado que sou Administrador, Quando excluo um termo rascunho informando o
  motivo, Então ele some da lista comum, o motivo, autor e data ficam no Log
  e no Histórico, e continua consultável em "Excluídos".
- Dado um termo assinado, Quando qualquer perfil (inclusive Administrador)
  tenta editar seu conteúdo ou excluí-lo, Então a ação é recusada e a
  assinatura e o comprovante permanecem intactos.
- Dado um termo em rascunho, Quando o Administrador o edita, Então a
  mudança vale e o Log guarda o antes e o depois; Quando o termo já foi
  enviado ou assinado, Então a edição é recusada.
- Dado um termo rascunho ou enviado excluído pelo Administrador, Então os
  equipamentos dele voltam a ficar disponíveis, como no cancelamento atual.
- Dado que sou colaborador com dois termos e existe um terceiro de outra
  pessoa, Quando abro Termos ou tento abrir o link direto do terceiro,
  Então vejo apenas os meus dois e o terceiro é recusado.
- Dado um registro "Gerado pelo Sistema" no histórico, Quando o
  Administrador edita o parecer, Então o selo "Editado" aparece com autor e
  data e a versão anterior continua consultável.
- Dado que existem alertas de estoque, Quando um colaborador abre o sino,
  Então não vê nenhum e o contador não os conta; Quando um Técnico abre,
  Então vê os alertas.
- Dado dois administradores, Quando um limpa suas notificações, Então o
  outro continua vendo as dele.
- Dado um CPF `123.456.789-00` ou telefone `(00) 91234-5678`, Quando o termo
  é salvo por qualquer caminho, Então é recusado com "CPF inválido" /
  "Telefone inválido".
- Dado o conjunto de termos, histórico e notificações existentes antes da
  mudança, Quando a mudança entra em vigor, Então todos continuam visíveis
  para os mesmos perfis, com o mesmo conteúdo.

## Decisões de Clarificação

Respostas do usuário em 2026-11-29 (itens 9 a 12 vieram da análise `analysis.md`).

1. **Colaborador vê os próprios termos?** Sim (FR04).
2. **Técnico vê alertas de estoque?** Sim, vê alertas (FR06). *Suposição:* a
   leitura de termos pelo Técnico continua como hoje, sem editar nem excluir.
3. **Excluir termo desaloca os equipamentos?** Sim, como o cancelamento atual.
4. **Termo assinado: excluir?** Bloqueado totalmente (FR03).
5. **Guardar fotos e PDFs de forma privada?** Sim (FR10 aprovado). Limite de
   espaço/custo não informado: verificar a cota no `/plan`.
6. **CPF/telefone antigos fora do padrão:** "corrigidos". *Interpretação a
   confirmar:* o sistema levanta a lista dos registros antigos inválidos e o
   Administrador os corrige; como termo assinado é imutável (FR03), os
   assinados com dado inválido ficam sinalizados, sem alteração.
7. **Registros virtuais do histórico passam a ser guardados?** Sim (FR11).
8. **Retenção de excluídos:** 5 anos (FR12).
9. **Quem edita e quando (aprofundamento da análise):** só termo em
   **rascunho** é editável, e só pelo Administrador (FR13).
10. **Notificações de outros tipos:** apenas `estoque` é restrita à equipe;
    checklist, SLA e demais tipos continuam visíveis a todos (FR06).
11. **Registro da alocação vigente no histórico:** não pode ser excluído
    (confirmado em 2026-11-29).
12. **CPF/telefone antigos inválidos:** o Administrador os corrige; os de
    termo assinado ficam só sinalizados (confirmado em 2026-11-29).
