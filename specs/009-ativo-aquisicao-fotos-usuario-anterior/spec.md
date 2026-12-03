# Especificação: Data de aquisição, fotos, usuário anterior e busca por dispositivo (issue #57)

## Contexto e Objetivo
- Hoje o cadastro de ativo não guarda **data de aquisição** nem **fotos do estado do equipamento**, e o histórico não mostra de quem o ativo veio nem para quem foi. No controle antigo (ClickUp) cada ativo tinha data de aquisição, responsável e fotos.
- Objetivo: registrar a aquisição e as fotos no cadastro, fotografar o estado na devolução, mostrar "Anterior → Novo" em todo o histórico, e achar dispositivos com facilidade (inclusive modelos iguais, distinguidos pela service tag).
- Valor: rastrear o ciclo de vida do equipamento e comprovar o estado na entrega e na devolução.

## Perfis afetados
- **Administrador e Técnico**: usam todas as ações novas (cadastrar com data/fotos, editar, devolver com fotos, registro retroativo, histórico, exportação). Cada ação nova exige a **mesma permissão da ação equivalente que já existe**; nenhum perfil novo é criado.
- **Usuário**: sem acesso a estas telas (como hoje). Se a spec 007 for implementada, as ações novas passam a obedecer também ao controle por módulo.

## Requisitos Funcionais (FR)
### Cadastro
- [FR01]: Novo Ativo ganha **Data de aquisição** (opcional, não aceita data futura), **Alocar a** (opcional) e **fotos de cadastro** (opcionais, com aviso de foto recomendada).
- [FR02]: Com colaborador, o ativo nasce **Alocado**, com registro de alocação como já existe; sem colaborador, nasce **Disponível**. A lista de "Alocar a" é a mesma de Alocações (colaboradores ativos do portal).
- [FR03]: Se a alocação falhar, o cadastro é desfeito. Se só as fotos falharem, o ativo é mantido e as fotos podem ser reenviadas.
- [FR04]: O ativo não guarda "responsável"; o responsável atual vem sempre da alocação. O cadastro não gera termo automaticamente.
- [FR05]: Ativos antigos continuam funcionando com a data vazia ("Não informado") e recebem data e fotos depois, pelo Editar Ativo, com auditoria.

### Fotos
- [FR06]: Fotos aceitas: JPG/JPEG, PNG e WEBP, até 10 MB cada e até 6 por registro; o original é guardado sem perda, listas usam miniatura e a orientação da foto é respeitada. Formato ou tamanho inválido é recusado.
- [FR07]: **Devolução e Realocação** têm o campo "Fotos do estado atual" (opcional, com aviso; reforçado quando a condição é Avariado) e mostram a foto de cadastro ao lado para comparação.
- [FR08]: As fotos de devolução ficam ligadas ao registro da devolução e **não podem ser editadas nem removidas**. Fotos de cadastro só saem pelo Editar Ativo, com auditoria e rastro no histórico. Falha no envio não impede a devolução; o reenvio é permitido.
- [FR09]: Fotos do **termo** continuam separadas: não aparecem no ativo nem no histórico, e as fotos do ativo não entram no termo.
- [FR10]: Detalhes e Ficha mostram fotos agrupadas por origem (Cadastro, Devolução) com ampliação (setas, nome, data, autor); sem foto: "Sem foto de cadastro" com atalho para adicionar.

### Usuário anterior
- [FR11]: Toda alocação, devolução e realocação gera um registro "usuário anterior → novo usuário" no histórico, junto com a ação. O anterior é lido do sistema, nunca digitado. Nomes e departamentos ficam como **foto do momento** e não mudam depois; inativos aparecem com "(inativo)".
- [FR12]: Novos tipos de registro: **Cadastro** (anterior: "Nenhum (ativo novo)") e **Registro retroativo** (para fatos antigos; não altera a alocação real).
- [FR13]: No formulário manual (Novo Registro / Parecer Técnico): "Usuário anterior" vem preenchido e somente leitura quando há alocação atual; sem alocação, é uma lista (com inativos e "Não informado"); texto livre deixa de existir. "Novo usuário" é lista de colaboradores ativos. Alocação e Desalocação deixam de ser opções manuais. Anterior e novo não podem ser iguais, salvo "Usuário permanece o mesmo"; inativo só vale como anterior.
- [FR14]: O filtro Colaborador encontra a pessoa como anterior **ou** novo.
- [FR15]: Registros já existentes são **reconstruídos** a partir das alocações (inclusive devolvidas), sem inventar data de aquisição nem fotos; sem histórico anterior: "Nenhum registrado". Um relatório informa quantos foram completados e quais ficaram ambíguos.

### Detalhes, histórico e busca
- [FR16]: Detalhes do ativo mostram aquisição e tempo de uso, responsável atual, usuário anterior imediato, cadeia de responsáveis, fotos por origem e atalho "Ver histórico do ativo".
- [FR17]: Histórico: **Ficha do dispositivo** ao filtrar por um ativo (UID, tipo, marca/modelo, service tag, serial/IMEI, status, aquisição, responsável atual, usuário anterior, nº de responsáveis, fotos, contadores); Linha do Tempo paginada do mais recente ao mais antigo, com service tag em modelos iguais.
- [FR18]: O seletor de ativo do histórico vira um **campo único com autocompletar**: uma linha por opção (UID · marca/modelo · service tag em destaque · status), busca por UID, service tag, serial/IMEI, marca, modelo e tipo ignorando maiúsculas, acentos, hífens e espaços, incluindo descartados e inativos (atenuados). A seleção vale na URL e o mesmo componente serve ao Novo Registro. "Buscar" passa a considerar service tag, serial/IMEI e marca.
- [FR19]: Exportar PDF/Excel respeita busca, dispositivo e filtros, com as colunas novas (service tag, aquisição, anterior, novo, condição, tipo de registro, quantidade de fotos por origem).
- [FR20]: Log do Sistema registra cadastro, edição de aquisição, inclusão/remoção de fotos de cadastro, devoluções com fotos e registros retroativos.

## Regras de Negócio
- Registros do histórico (nomes e fotos de devolução) são imutáveis pela interface; correções entram como novo registro. Edição e exclusão de registros do sistema seguem exclusivas do Administrador (spec 006).
- Se a lista de colaboradores do portal estiver fora do ar, o cadastro funciona **sem alocar**, com aviso.
- Exclusão definitiva do ativo remove também suas fotos.
- Termos assinados e as proteções da spec 006 não mudam.

## Fora do Escopo (Out of Scope)
- Gerar termo automático no cadastro.
- Fotos de termo no histórico do ativo.
- Criar colaborador ou salvar nome em texto solto.
- Alterar o modelo de alocações.
- Importação em massa do ClickUp (ver pergunta C2; se entrar, é uma entrega à parte).

## Cenários de Aceitação
1. Cadastro completo (colaborador, data, 2 fotos): ativo Alocado, alocação e registros no histórico, fotos visíveis em Detalhes.
2. Cadastro mínimo (sem data, fotos nem colaborador): ativo Disponível, aviso de foto, aparece em Nova Alocação.
3. Data futura é bloqueada; data vazia é aceita.
4. PDF, arquivo acima de 10 MB e sétima foto são recusados.
5. Falha de rede nas fotos: ativo mantido e reenvio possível; falha na alocação: cadastro desfeito.
6. Devolução com condição Avariado e fotos: aviso reforçado; registro com condição e fotos; foto de cadastro permanece.
7. Cadeia A → B → C: Detalhes lista B e A como anteriores, com períodos corretos.
8. Colaborador muda de departamento depois: registros antigos mantêm o departamento da época; inativo aparece "(inativo)".
9. Os 6 Dell Inspiron 15 3520 se distinguem na busca pela service tag; ativo sem service tag mostra o serial.
10. Filtro Colaborador encontra quem foi só usuário anterior.
11. Registro retroativo é identificado e não altera a alocação real.
12. Ativo antigo sem data e sem fotos abre Detalhes sem erro, com "Não informado".
13. Cada ação nova, testada direto no servidor com cada perfil, tem resultado idêntico ao da ação equivalente existente.

## Perguntas para o /clarify (itens marcados [confirmar] na issue)
- C1. Gerar retroativamente o registro "Cadastro" (data de criação) para ativos existentes?
- C2. A importação em massa do ClickUp entra nesta entrega ou vira outra?
- C3. Remover Alocação e Desalocação do formulário manual: confirmado?
- C4. No PDF exportado, incluir miniaturas quando o resultado for de um único dispositivo?
- C5. Ao excluir definitivamente um ativo, manter seus registros de histórico como cópia (UID e descrição)?
- C6. Sobreposição com a spec 006: o histórico já edita fotos de registro (limite de 6 e 10 MB). As fotos de devolução seguem o mesmo limite?
