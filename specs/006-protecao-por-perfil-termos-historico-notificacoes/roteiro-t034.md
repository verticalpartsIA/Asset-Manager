# Roteiro T034 — validação por perfil no site real

Site: https://assetmanager.vpsistema.com (entrar pelo card do portal vpsistema). Tempo: cerca de 45 a 60 min.
Perfis necessários: **Administrador**, **Técnico**, **Colaborador** (um que tenha um dos 3 termos assinados reais).

**Regra de ouro:** não altere nada nos 3 termos reais (são assinados). Use só os termos de teste da Preparação.
**Aviso:** termo ou registro "excluído" some da lista, mas fica guardado 5 anos (exclusão lógica). Os de teste não podem ser apagados de verdade. Use poucos.

Marque cada item com ✅ (passou) ou ❌ (falhou, anote o que viu e tire um print).

## 0. Preparação (Administrador)

- [ ] 0.1 Abra o site e force atualização (**Ctrl+F5**). Confira que `/version.json` mostra o commit `c89c376`.
- [ ] 0.2 Em **Termos** → **+ Novo termo**: escolha um colaborador de teste e **1 ativo livre** de teste. CPF `529.982.247-25`, telefone `(11) 91234-5678`. Salve. Resultado: termo **T-A** em "Pendente de envio".
- [ ] 0.3 Repita para o **T-B** (outro ativo livre) e clique **Enviar** → **Gerar link e enviar**. Resultado: T-B fica "Enviado".
- [ ] 0.4 Anote os códigos de T-A e T-B.

## A. Administrador

- [ ] A1 (cenário 9) **+ Novo termo**: digite CPF `123.456.789-00` e saia do campo → aparece "CPF inválido". Telefone `(00) 91234-5678` → "Telefone inválido". Não deve salvar.
- [ ] A2 (cenário 6) **T-A → Editar**: troque o telefone para `(21) 98888-7777` → salva. Abra **Log do Sistema** → "Termo Editado" com antes e depois e o **CPF mascarado** (`***.`).
- [ ] A3 (cenário 6) **T-B** (enviado): **não** deve ter botão **Editar**. Só PDF, Excluir, Reenviar, Cancelar.
- [ ] A4 (cenário 3) Um dos **3 termos assinados**: só o botão **PDF**. Sem Editar nem Excluir.
- [ ] A5 (cenário 2) **T-A → Excluir**: sem motivo → erro "Informe o motivo". Com motivo ("teste") → termo some da lista, o ativo volta a ficar **Disponível**, e o **Log** registra "Termo Excluído" com o motivo.
- [ ] A6 (cenário 2) Em **Termos**, filtro **Status → Excluídos**: T-A aparece com o motivo e a data.

## B. Administrador — histórico (use o registro criado ao alocar o T-B ou um de teste)

- [ ] B1 (cenário 5) **Histórico de Ativos**: num registro "Gerado pelo Sistema" do ativo de teste → **Editar Parecer** → salvar. Aparece o selo **Editado** e o botão **Versões (1)**; ao abrir mostra o texto antigo.
- [ ] B2 **Ctrl+F5**: o selo **Editado** continua (veio do servidor).
- [ ] B3 O registro da **alocação vigente** (tipo Alocação, ativo ainda alocado): **Excluir** deve ser **recusado** com mensagem.
- [ ] B4 Excluir um registro **comum** (devolução do ativo de teste) com motivo → some; some também para o Técnico (item C3).
- [ ] B5 **Cancele o T-B** (Termos → Cancelar) para devolver o ativo de teste.

## C. Técnico

- [ ] C1 (cenário 1) **Termos**: sem **+ Novo termo**, sem **Editar**, sem **Excluir** em nenhum termo. Vê os termos (leitura).
- [ ] C2 (cenário 7) Sino de notificações: **vê** os alertas de estoque (cerca de 60).
- [ ] C3 **Histórico**: sem botões Editar/Excluir; **não** vê o registro excluído em B4; vê o selo **Editado** de B1.

## D. Colaborador

- [ ] D1 (cenário 4) Menu mostra **Meus termos**. Lista só os termos **dele** (não os de outras pessoas). Só botão **PDF**.
- [ ] D2 (cenário 7) Sino: **sem** alertas de estoque.
- [ ] D3 Sem acesso a Histórico, Alocações e Configurações (como antes).

## E. Notificações por usuário (cenário 8)

- [ ] E1 Como **Administrador**: sino → **Limpar**. Ctrl+F5: continua limpo para você.
- [ ] E2 Como **Técnico** (ou outro Administrador): o sino **ainda mostra** os alertas. **Marcar todas como lidas** no Técnico não muda o contador do Administrador.

## F. Continuidade (cenário 10)

- [ ] F1 Administrador: **3 termos assinados** continuam na lista, com nomes e datas corretos.
- [ ] F2 Histórico: os registros antigos continuam visíveis para Administrador e Técnico.
- [ ] F3 Painel de pendências em **Termos** ("Termos a corrigir"): mostra os 3 assinados com CPF fora do padrão como **"assinado: não editável"**, sem botão de corrigir.

## O que eu confirmo no banco (T033, sem você)

Técnico não edita nem exclui termo pela API; termo assinado recusa qualquer alteração; delete físico recusado; colaborador não lê termo de outro nem alerta de estoque; CPF/telefone inválidos recusados fora da tela.

## Como responder

Cole aqui só os itens **❌** (código do item, o que viu, print se puder). Se tudo passou, escreva "roteiro ok".
