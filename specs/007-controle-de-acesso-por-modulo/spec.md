# Especificação: Controle de Acesso por Módulo e Usuário (issue #59, parte B)

## Contexto e Objetivo
- Hoje o acesso ao sistema é definido apenas pelo perfil (Administrador, Técnico, Usuário). Não é possível liberar ou bloquear módulos individualmente por pessoa.
- Objetivo: permitir que o Administrador defina, para cada pessoa, quais módulos do menu lateral ela acessa e quais ações pode executar em cada um, partindo de perfis-base editáveis.
- Valor: dar a cada pessoa o acesso mínimo necessário (ex.: técnico que só consulta Ativos, sem descartar) sem depender de mudar o perfil inteiro.
- Fonte da issue: #59 (parte B). A parte A (limpeza de Configurações) é tratada à parte.

## Perfis afetados
- **Administrador**: acesso total sempre; é o único que gerencia acessos; vê a nova seção em Configurações.
- **Técnico**: passa a ter acesso conforme o que for marcado; sem marcações personalizadas, mantém exatamente o acesso atual.
- **Usuário**: idem; sem personalização mantém o acesso atual (Meus dispositivos, chamados, ciência de checklists/termos).

## Requisitos Funcionais (FR)
- [FR01]: Em Configurações, nova seção "Controle de Acesso" com lista e busca de pessoas (colaboradores do portal e contas de equipe) e botão "Gerenciar acesso" por pessoa. Visível apenas a quem tem a permissão "Gerenciar acessos" (por padrão, só Administrador).
- [FR02]: "Gerenciar acesso" abre um painel com cabeçalho (foto, nome, e-mail), o **perfil-base da pessoa (Administrador, Técnico ou Usuário) exibido e não editável aqui, pois vem do portal** (ver Decisões de Clarificação 2), e um cartão por módulo.
- [FR03]: Módulos e ações: Dashboard (Visualizar); Relatórios (Visualizar, Exportar); Ativos (Visualizar, Cadastrar, Editar, Alterar status, Descartar, Gerar etiqueta/QR); Estoque (Visualizar, Editar); Colaboradores (Visualizar); Alocações (Visualizar, Criar, Encerrar); Termos de responsabilidade (Visualizar, Gerar, Assinar/Baixar); Suporte (Visualizar, Atender/Responder); Histórico de Ativos (Visualizar); Checklists (Visualizar, Criar, Executar); Log do Sistema (Visualizar); Configurações/Gerenciar acessos.
- [FR04]: Cada cartão tem caixa de grupo que marca/desmarca todas as ações, contador "x/y" de ações liberadas e estado parcial (indeterminado) quando nem todas estão marcadas. Ações são individuais (ex.: liberar só "Visualizar" em Ativos).
- [FR05]: O perfil-base pré-preenche as marcações com o acesso padrão dele; o Administrador pode então **retirar** ações, uma a uma (v1: não é possível conceder acima do padrão do perfil; ver Decisões de Clarificação 5).
- [FR06]: Para pessoa com perfil Administrador, todas as caixas ficam marcadas e desabilitadas, com a nota "Administradores têm acesso total por padrão".
- [FR07]: Botão Salvar com confirmação visual. A alteração só vale após salvar.
- [FR08]: O menu lateral mostra somente os módulos em que a pessoa logada tem ao menos "Visualizar".
- [FR09]: Cada ação sem permissão fica indisponível na tela (botão oculto ou desabilitado) e também é recusada pelo servidor, mesmo se tentada fora da interface (acesso direto a tela/endereço ou chamada direta). A recusa exibe "Sem permissão".
- [FR10]: Toda alteração de permissão ou perfil-base gera registro no Log do Sistema: quem alterou, para quem, valores antes e depois.
- [FR11]: Proteção contra bloqueio total: não é possível remover o último Administrador com "Gerenciar acessos", nem o administrador retirar o próprio acesso de administrador.
- [FR12]: No lançamento, ninguém perde o acesso que tem hoje: Administrador = total; demais pessoas = permissões equivalentes ao perfil atual.
- [FR13]: Edição e exclusão de registros gerados pelo sistema no Histórico de Ativos continuam exclusivas do Administrador, independentemente de marcações (não são permissões configuráveis). Idem para exclusão definitiva e as proteções da spec 006 (termos assinados imutáveis, exclusão lógica com motivo, retenção de 5 anos).
- [FR14]: Mudar o perfil de alguém **no portal** altera o perfil-base na hora. As retiradas já salvas no Asset Manager permanecem; ações que o novo perfil-base não tem deixam de valer. Nesta versão não existe concessão acima do padrão do perfil.

## Regras de Negócio
- O Administrador sempre tem acesso total; sua permissão não é editável.
- "Visualizar" é pré-requisito das demais ações do módulo: marcar qualquer ação marca Visualizar; desmarcar Visualizar desmarca todas do módulo.
- O que o usuário vê na lista de dados continua limitado pelas regras de perfil existentes (spec 006): por exemplo, Colaborador só vê os próprios termos, independentemente de ter "Visualizar" em Termos.
- Permissões nunca ampliam o acesso a dados protegidos pela spec 006 além do que o perfil permite (ex.: Técnico não edita nem exclui termos mesmo que todas as caixas estejam marcadas). Na v1 as permissões só **retiram** ações abaixo do padrão do perfil.
- Alterações de permissão valem a partir do próximo carregamento de tela da pessoa afetada (sem exigir novo cadastro).
- Apenas "Gerenciar acessos" altera permissões; ter essa permissão não é dada automaticamente a Técnico.

## Fora do Escopo (Out of Scope)
- Remover as seções Departamentos, Cargos e Usuários do Sistema (parte A da #59).
- Criar, editar ou excluir colaboradores, alterar foto ou senha no Asset Manager (continua no portal).
- Exclusão física de dados legados.
- Permissões por registro individual (ex.: só alguns ativos) ou por departamento.
- Permissões com prazo de validade.

## Cenários de Aceitação
1. Dado um Administrador, quando abre Configurações, então vê "Controle de Acesso"; Técnico e Usuário não veem.
2. Dado o painel de uma pessoa Técnico, quando o Administrador marca só "Visualizar" em Ativos e salva, então na próxima carga a pessoa vê Ativos sem botões de cadastrar/editar/descartar e o servidor recusa essas ações se tentadas diretamente.
3. Dado um módulo desmarcado por completo, quando a pessoa tenta abrir diretamente seu endereço, então vê "Sem permissão" e nenhum dado.
4. Dado o cartão Ativos com 2 de 6 ações marcadas, então mostra "2/6" e a caixa de grupo em estado parcial; clicar na caixa marca as 6; clicar de novo desmarca todas.
5. Dado um Administrador sendo editado, então todas as caixas aparecem marcadas e desabilitadas com a nota de acesso total.
6. Dada a tentativa de alterar o acesso de um Administrador, ou de editar o próprio acesso, então a operação é recusada com explicação. (O papel de Administrador vem do portal e não é alterado por este sistema; por isso não há como rebaixar o último Administrador aqui.)
7. Dada uma alteração salva, então o Log do Sistema mostra autor, pessoa afetada, antes e depois.
8. Dado o primeiro acesso após o lançamento, então todo usuário existente continua acessando exatamente o que acessava antes.
9. Dado um Técnico com todas as marcações em Histórico e Termos, então ainda não edita nem exclui termos nem registros do sistema (permanecem do Administrador).
10. Dado um Colaborador com "Visualizar" em Termos, então vê somente os próprios termos.

## Clarificações
1. **Origem das permissões (resposta do usuário, 2026-12-03):** o Asset Manager **reaproveita as permissões e papéis do VP Sistema**, em vez de manter um cadastro paralelo. Consequências a detalhar no `/plan`: quem é Administrador/Técnico/Usuário e quais módulos cada pessoa acessa passam a ter o portal como fonte; o painel "Controle de Acesso" do Asset Manager edita apenas as permissões **deste** sistema e não duplica foto, senha ou cadastro de pessoa.
2. **Contas de Técnico (premissa derivada da resposta 1, a confirmar no `/plan`):** como as pessoas vêm do portal, os Técnicos passam a ser definidos lá, e a seção "Usuários do Sistema" local (parte A da #59) deixa de ser necessária. Hoje não há Técnico em produção; os primeiros serão marcados no portal.
3. **Levantamento do portal (2026-12-03, somente leitura):**
   - O portal já tem controle de acesso **por sistema**: o Asset Manager é o módulo `asset-manager`. Há exceções por pessoa (32 registros para este módulo, todos de bloqueio) e regras por **departamento + nível** (nenhuma cadastrada para o Asset Manager).
   - O portal também tem um **catálogo de submódulos** por sistema (cotação-importação e requisições já o usam), com chave, rótulo, grupo e ordem. **O Asset Manager não tem entradas nesse catálogo**, mas pode se registrar nele seguindo o mesmo padrão.
   - O catálogo e as exceções do portal têm granularidade de **módulo**, não de **ação** (Visualizar, Editar, Descartar...). A granularidade por ação do FR03/FR04 precisa de decisão no `/plan`: guardar as ações no portal ou no Asset Manager.
   - Hoje o Asset Manager deriva o papel do **nível** do perfil do portal (Administrador, Líder, Colaborador; nenhum nível de Técnico em uso). São 49 pessoas ativas: 5 com nível Administrador, 6 Líderes e 38 Colaboradores.
4. **Pendente para o `/plan`:** decidir a fonte das ações por módulo (portal ou local), como o servidor valida a permissão (RLS) e como mapear Líder (hoje tratado como usuário comum).

## Decisões de Clarificação
Respostas do usuário em 2026-12-03 (as perguntas ficam registradas para documentar o porquê).

1. **Onde ficam as ações por módulo (Visualizar, Editar, Descartar...)?** → **No Asset Manager.** Tabela própria com proteção no banco (RLS); o portal segue decidindo apenas se a pessoa entra no sistema (módulo `asset-manager`). Nenhuma mudança no catálogo ou nas permissões do portal para guardar ações.
2. **Como o sistema identifica um Técnico?** → **Pelo portal (vpsistema.com).** A permissão de Técnico vem do portal, e o Asset Manager compartilha o mesmo banco que o portal. Consequências:
   - O perfil-base (Administrador / Técnico / Usuário) de cada pessoa é **lido do portal** e aparece no painel como informação; o painel **não o altera**. O painel edita apenas as ações por módulo dentro do Asset Manager.
   - Isso ajusta o FR02 e o FR05: o seletor de perfil-base deixa de ser editável aqui e passa a mostrar o perfil vindo do portal, que pré-preenche as ações.
   - **Dependência fora deste repositório:** hoje o portal não tem nível Técnico em uso (só Administrador, Líder e Colaborador). Para existir Técnico, o portal precisa passar a oferecer esse papel. O `/plan` deve definir como (novo nível ou outro marcador do portal) e quem altera o portal. Até lá, ninguém é Técnico.
3. **Quem vira Técnico/gestão no lançamento?** → **Administrador do portal = Administrador; todos os demais = Usuário.** Mantém exatamente o acesso de hoje (5 Administradores, 6 Líderes e 38 Colaboradores; Líder e Colaborador entram como Usuário). Técnicos serão definidos depois, no portal, e passam a valer sem nova entrega.
4. **Quem usa "Gerenciar acessos" e quando a mudança vale?** → **Somente o Administrador, sem delegação nesta versão.** A pessoa afetada vê a mudança no próximo carregamento de tela; o servidor já recusa ações sem permissão desde o momento em que a mudança é salva.

### Ajustes decorrentes nas regras
- FR14 passa a dizer: mudar o perfil de alguém **no portal** altera o perfil-base na hora; personalizações de ações já salvas no Asset Manager permanecem, mas nunca concedem mais do que o perfil-base permite, a menos que o Administrador conceda explicitamente.
- "Gerenciar acessos" não é delegável (sem concessão a Técnico) nesta versão; a trava do último Administrador (FR11) continua valendo.

### Pontos deixados para o /plan
- Como o Asset Manager lê o perfil-base do portal com segurança no servidor (mesmo banco).
- Como o portal passa a expor o papel de Técnico e quem faz essa mudança.
- Modelo de dados das ações por módulo e das regras de proteção no banco; migração do estado inicial (FR12).
- Tratamento da regra atual que deduz o papel pelo texto do nível ("tecn", "suporte"), que deve ser substituída pela fonte definida acima.
5. **Concessão acima do padrão (resposta do usuário, 2026-12-05):** **v1 só retira.** O Administrador pode retirar ações abaixo do padrão do perfil-base; conceder ação que o perfil não tem (ex.: Usuário editar ativos) fica fora desta versão e, se for desejada, será objeto de nova especificação.

### Ajustes decorrentes da análise (2026-12-05)
- FR02, FR05, FR14, Regras de Negócio e Cenário 6 foram reescritos para refletir as decisões 2 e 5 (ver `analysis.md`, itens 1, 2 e 7).
- Acréscimo ao FR10: o Log do Sistema exibe as entradas de auditoria de acessos (autor, pessoa, antes e depois).
- Acréscimo ao FR12: o acesso padrão de cada perfil espelha o acesso **efetivo atual no servidor e na carga do sistema** (não apenas o que a tela mostra), conforme inventário feito antes da migração.
