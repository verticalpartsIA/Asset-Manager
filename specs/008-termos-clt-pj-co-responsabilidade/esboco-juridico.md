# Esboço para análise do Jurídico — Termos CLT/PJ e co-responsabilidade

> **Natureza deste documento:** esboço de trabalho preparado pela equipe de TI para o Jurídico da VerticalParts. **Não é parecer nem texto contratual.** Lista o que o sistema pretende fazer (issues #61 e #62) e as perguntas que só o Jurídico pode decidir. Os textos oficiais dos termos são os `.docx` anexados à issue #61 e não são reproduzidos aqui. Nenhum dado pessoal real consta neste arquivo.

> **Preenchimento (Jurídico):** as respostas abaixo foram extraídas exclusivamente dos dois modelos vigentes — *Termo de Responsabilidade e Uso de Equipamentos — Empregado CLT* e *— Prestador de Serviços (PJ)* —, com indicação da cláusula. O texto original deste esboço foi mantido sem alteração. Onde os termos não tratam do ponto, consta **⚠ PENDENTE**.

## 1. O que o sistema pretende fazer (resumo)

1. Dois modelos de termo: **CLT** (empregado) e **PJ** (CONTRATADA + USUÁRIO interveniente), cada um com versão própria.
2. Emissão em **PDF**, com cabeçalho oficial em todas as páginas, tabela de equipamentos (item, marca/modelo, série, patrimônio, estado) e fotos no Anexo 1.
3. **Assinatura eletrônica sem login**: link único por pessoa (WhatsApp ou e-mail), assinatura desenhada na tela, com registro de nome digitado, CPF/RG, data/hora, IP e navegador, e **hash SHA-256** do documento.
4. **Co-responsabilidade**: de 1 a 4 pessoas assinam o mesmo termo para o mesmo conjunto de equipamentos; o termo só conclui quando todos assinarem.
5. Termo assinado **não pode ser alterado**; exclusão é lógica, com motivo, e o registro é **guardado por 5 anos** (regra já em produção).

> **Conferência com os termos:**
> - **Item 1** — confere. CLT: partes EMPRESA e COLABORADOR. PJ: EMPRESA, CONTRATADA (representada por representante legal) e PROFISSIONAL USUÁRIO (interveniente).
> - **Item 2** — confere. Tabela da cláusula 1 nos dois termos: Item / Marca-Modelo / Nº de série / Nº de patrimônio / Estado de conservação. Itens pré-listados: Notebook, Carregador, Teclado, Mouse, Headset, Monitor, Outros/licenças. Fotos no **Anexo 1** (cl. 1.3). Cabeçalho: imagem com logotipo VERTICALPARTS; rodapé: "Página X de Y".
> - **Item 3** — os dois termos admitem assinatura eletrônica (cl. 11.5). Ver seção A.
> - **Item 4** — ⚠ os termos preveem **um** Colaborador (CLT) ou **um** USUÁRIO (PJ). Não há previsão de múltiplos signatários. Ver seção D.
> - **Item 5** — alterações do termo dependem de aditivo/ajuste escrito (cl. 11.2, CLT e PJ). Os termos não tratam de exclusão lógica nem do prazo de 5 anos do registro no sistema.
> - ⚠ **Assinantes previstos nos termos que o fluxo do sistema não menciona:** além do Colaborador/CONTRATADA/USUÁRIO, a tabela de assinaturas exige **"Pela VERTICALPARTS Ltda."** e **Testemunha 1 e Testemunha 2** (nome legível e CPF), além de **Local e data**.

## 2. Perguntas para o Jurídico

### A. Validade da assinatura eletrônica

* A assinatura desenhada + dados de identificação (nome, CPF, IP, navegador, data/hora, hash) é **suficiente** para este tipo de documento, ou o Jurídico exige outro nível (ex.: assinatura avançada/qualificada, código de confirmação por SMS/e-mail, ICP-Brasil)?
* A comprovação de **quem** estava com o aparelho no momento da assinatura é suficiente só com o link enviado ao telefone cadastrado? Quer verificação adicional (código de uso único)?
* O texto deve declarar expressamente a aceitação do meio eletrônico? Se sim, qual redação?

> **Resposta (termos):**
> - **Nível de assinatura:** os termos exigem apenas *plataforma que garanta a autoria e a integridade*, com base na **Lei nº 14.063/2020 e MP nº 2.200-2/2001**, com os mesmos efeitos da assinatura manuscrita (cl. 11.5, CLT e PJ). Não fixam o nível (simples, avançada ou qualificada). **⚠ PENDENTE:** decisão sobre o nível e o conjunto de evidências. O ideal seria pela ICP.
> - **Código de uso único (OTP):** não previsto nos termos. **⚠ PENDENTE.**
> - **Aceitação do meio eletrônico:** **já consta** na cl. 11.5 dos dois termos, que admite a assinatura eletrônica do Termo *e de seus anexos*. Não é preciso nova redação, salvo decisão em contrário.

### B. Termo CLT (empregado)

* Quais cláusulas sobre **responsabilidade por dano, perda, roubo e mau uso** são permitidas? Em especial, a previsão de **desconto em folha** só é válida em caso de dolo ou com acordo prévio e expresso? Qual redação o Jurídico adota?
* O texto atual distingue **culpa, negligência e dolo**? O Jurídico quer manter essa gradação no modelo?
* Devolução ao desligamento: prazo, estado esperado do equipamento e consequências.

> **Resposta (termo CLT):**
> - **Responsabilidade (cl. 7):**
>   - Desgaste natural não é cobrado (7.1).
>   - Reparo/reposição só em caso de **dolo ou culpa comprovada** (negligência, imprudência, imperícia, mau uso, uso indevido ou descumprimento do Termo), com **nexo de causalidade** (7.2). Rol exemplificativo de mau uso nas alíneas *a* a *i*.
>   - Excludentes: vício de fabricação, falha de software ou de configuração feita pelo TI, caso fortuito/força maior (art. 393 CC) e furto/roubo quando observadas as cautelas da 6.1 e feitas as comunicações da 6.2 e 6.3 (7.3).
>   - Valor: custo do reparo comprovado por orçamento/NF ou, em perda/dano irreparável, **valor de mercado depreciado** na data do fato, não o de um aparelho novo (7.4).
>   - Procedimento prévio: comunicação escrita com valor, causa e laudo técnico, **5 dias úteis** para defesa e decisão fundamentada por escrito (7.5).
> - **Desconto em folha (7.6):** no **dolo**, independe de ajuste prévio (art. 462, §1º, CLT). Na **culpa**, o Colaborador **autoriza expressamente no próprio Termo**, em parcelas mensais acordadas, cada uma limitada a **30% da remuneração líquida**. Na rescisão, o limite é **1 remuneração** (art. 477, §5º, CLT), e o saldo é cobrado por acordo ou pelas vias legais. **Não há desconto** por simples furto, roubo ou desgaste natural.
> - **Gradação:** **sim**, o termo distingue dolo e culpa (com negligência, imprudência e imperícia como modalidades de culpa), com consequências diferentes no desconto (7.2 e 7.6).
> - **Devolução (cl. 8):**
>   - *Prazo:* imediato, a contar da solicitação, quando nas dependências da empresa (8.1). Em home office, trabalho externo ou afastamento, **até 24 horas**, com entrega no local indicado ou por transportadora custeada pela empresa, salvo impossibilidade justificada (8.2). No desligamento, por qualquer motivo, **até o último dia de trabalho** (ou na forma da 8.2 em home office) (8.3).
>   - *Estado esperado:* com todos os acessórios, **senhas e PIN de acesso**, desvinculado de contas pessoais e sem apagar ou alterar dados da empresa (8.1). Conferência com base na cl. 1 e conferência técnica em até **5 dias úteis** (8.4).
>   - *Consequências:* notificação escrita para devolver em **3 dias úteis**. Persistindo a recusa, medidas judiciais para reaver o bem, apuração do valor (7.4 e 7.5) e desconto nos limites da 7.6, sem prejuízo da responsabilidade civil e criminal (8.5).

### C. Termo PJ (prestador de serviços)

* Como o termo se vincula ao **contrato principal** (número e data)? Esses campos são obrigatórios?
* Papel do **USUÁRIO interveniente** (pessoa física que usa o equipamento em nome da CONTRATADA): quais obrigações ele assume pessoalmente e quais ficam com a CONTRATADA?
* Quem responde por dano ou perda, a CONTRATADA, o USUÁRIO ou ambos, e em que termos?

> **Resposta (termo PJ):**
> - **Vínculo com o contrato principal:** na qualificação da CONTRATADA consta o campo *"contrato nº/data ____ ('Contrato Principal')"* (um único campo para número e data). O comodato é **obrigação acessória ao Contrato Principal e restrita à sua execução** (1.2), e o Termo é **acessório ao Contrato Principal** (11.1). Finalidade, local de uso, devolução, sanções e foro remetem a ele (2.1, 2.3, 8.1–8.3, 10.1, 11.4). **⚠ PENDENTE:** os termos não dizem se o campo é obrigatório no sistema, nem se número e data devem ser campos separados.
> - **Papel do USUÁRIO:** sua assinatura *confirma ciência e compromisso com as regras de uso e segurança*, e a **CONTRATADA continua responsável pelas obrigações contratuais e patrimoniais** (qualificação das partes e declaração final).
>   - *Obrigações do USUÁRIO (sozinho ou com a CONTRATADA):* observar as regras de uso e segurança (3.1, que a CONTRATADA deve assegurar), sigilo (4.1), vedação de cópia para contas pessoais ou IA externa (4.2), remover arquivos particulares sem apagar dados corporativos (4.3), declarar ciência da Política de Segurança (4.4), comunicar imediatamente incidentes ao TI (6.2) e colaborar na apuração de furto ou roubo (6.3).
>   - *Obrigações da CONTRATADA:* guarda e conservação durante o comodato e orientação ao USUÁRIO (6.1), registro de BO (6.3), comunicação de mudança do local de guarda (2.4), devolução (8.1–8.5), responsabilidade financeira (cl. 7), dar ciência da Política ao USUÁRIO (4.4). Designar outro usuário só com autorização prévia da EMPRESA (2.2), e a substituição do USUÁRIO exige atualização do **Anexo 2** (8.3).
> - **Quem responde por dano ou perda:** **a CONTRATADA**, pelos custos comprovados de reparo ou reposição decorrentes de **dolo ou culpa de seus representantes ou usuários autorizados**, com dano efetivo e nexo causal. O simples descumprimento formal de regra não gera, sozinho, dever de indenizar (7.2). Furto ou roubo não geram cobrança automática (7.3). O valor segue a mesma regra de mercado depreciado (7.4), com defesa em **5 dias úteis** (7.5) e pagamento em **10 dias úteis**, **sem compensação automática** e **sem natureza de desconto salarial do USUÁRIO** (7.6). Em atraso na devolução, cabe aluguel na forma do **art. 582 do CC** (8.5).

### D. Co-responsabilidade (equipamento usado por até 4 pessoas)

* A responsabilidade é **solidária**, **proporcional** ao uso ou **individual por período**? O texto precisa de uma cláusula específica para uso compartilhado/em escala?
* Se uma pessoa **não assinar** (recusa, ausência, expiração do link), o termo concluído com as demais vale? Ou o equipamento fica **bloqueado para entrega** até todos assinarem (comportamento proposto)?
* Pode um mesmo termo misturar pessoas CLT e PJ? A proposta atual é **um tipo por termo**; confirmar.
* Como registrar **quem estava com o equipamento em cada data** para fins de cobrança de dano? O histórico de ativos pode servir de prova ou é preciso um registro de turnos?

> **Resposta (termos):** nenhum dos dois termos prevê uso compartilhado nem mais de um Colaborador ou USUÁRIO por termo.
> - **Natureza da responsabilidade:** **⚠ PENDENTE.** Sem previsão nos termos. Não existe cláusula de co-responsabilidade.
> - **Falta de assinatura de um dos co-responsáveis:** **⚠ PENDENTE.** Sem previsão.
> - **Misturar CLT e PJ:** os termos têm regimes incompatíveis entre si: desconto em folha e sanção disciplinar no CLT (7.6, 10.1) contra cobrança contratual sem desconto salarial e sem natureza disciplinar no PJ (7.6, 10.1). Isso é compatível com "um tipo por termo", mas **⚠ PENDENTE** a confirmação expressa.
> - **Registro de quem estava com o equipamento:** o PJ prevê o **Anexo 2** para registrar substituição, acréscimo, troca de USUÁRIO e devolução (definição de "equipamentos" e cl. 8.3, 8.4, 9.1, 9.4). O CLT não tem anexo equivalente. Não há previsão de registro de turnos. **⚠ PENDENTE.**
> - ⚠ **Observação:** o PJ menciona o **Anexo 2** em várias cláusulas, mas o `.docx` só contém o Anexo 1. É preciso o modelo do Anexo 2.

### E. LGPD e dados pessoais

* Base legal e finalidade para tratar **CPF/RG, telefone, IP, navegador e imagem da assinatura**. Qual a redação do aviso de privacidade que aparece na página do link?
* **Prazo de retenção:** hoje 5 anos após a exclusão lógica. O Jurídico confirma esse prazo, ou quer outro (ex.: vinculado ao fim do vínculo ou à prescrição aplicável)?
* Quem é o **contato de privacidade** a exibir no termo PJ (campo da contratante)?
* **Fotos do equipamento** podem conter pessoas ou ambientes. Há restrição de uso?
* Compartilhamento do mesmo e-mail por duas pessoas (alerta previsto no sistema): existe risco a tratar?

> **Resposta (termos):**
> - **Base legal:** os termos tratam só dos dados **de monitoramento**. CLT: **art. 7º, V e IX, da LGPD**, com acesso restrito e pelo prazo necessário (5.3). PJ: *bases legais aplicáveis* e prazo necessário à finalidade (5.4). Nada sobre os dados coletados na assinatura (CPF/RG, telefone, IP, navegador, imagem da assinatura) nem sobre o aviso de privacidade da página do link. **⚠ PENDENTE.**
> - **Retenção:** os termos não tratam da retenção do registro do termo assinado. Os 5 anos que aparecem nos termos são o **prazo do dever de confidencialidade** após o fim do vínculo ou contrato (4.1, CLT e PJ), e não se confundem com a retenção dos dados no sistema. **⚠ PENDENTE.**
> - **Contato de privacidade (PJ):** o campo existe na cl. 5.4, mas está **em branco** no modelo. **⚠ PENDENTE:** indicar o contato.
> - **Fotos do equipamento:** previstas no Anexo 1 (cl. 1.3), sem restrição de uso. **⚠ PENDENTE.**
> - **E-mail compartilhado:** sem previsão. **⚠ PENDENTE.**

### F. Documento e cabeçalho

* Os dados fixos da contratante (CNPJ, endereço da sede, cabeçalho oficial, rodapé) estão aprovados? Quem os mantém atualizados?
* Alteração de texto depois de emitido: confirmar que termos já emitidos **mantêm a versão** com que foram assinados (comportamento atual).
* O PDF deve trazer aviso de que a versão válida é a armazenada no sistema, com o hash para conferência?

> **Resposta (termos):**
> - **Dados fixos:** razão social **VERTICAL PARTS - INDUSTRIA E COMERCIO DE PECAS PARA ESCADAS, ESTEIRAS ROLANTES E ELEVADORES LTDA** O **CNPJ 15.822.325/0001-27 e o endereço da sede Rua Armandina Braga de Almeida, nº 383, Jd. Santa Emilia, Guarulhos/SP, CEP 07.141-003** nos dois modelos. Cabeçalho: imagem com o logotipo VERTICALPARTS. Rodapé: "Página X de Y".
> - **Versão:** alterações do Termo dependem de **aditivo escrito** (CLT 11.2) ou **ajuste escrito** (PJ 11.2). Regras técnicas de segurança e políticas internas podem ser atualizadas mediante comunicação. Isso é coerente com manter a versão assinada, mas o termo não trata do versionamento no sistema.
> - **Aviso de versão válida e hash no PDF:** sem previsão. **⚠ PENDENTE.**

## 3. O que a TI precisa de volta

1. Resposta (ou decisão) para cada pergunta acima, mesmo que seja "manter como está".
2. Os `.docx` finais aprovados de **CLT** e **PJ**, com as variáveis marcadas.
3. Redação aprovada do **aviso de privacidade** e da **cláusula de co-responsabilidade**.
4. Indicação do responsável que aprova novas versões dos modelos.

Enquanto isso não chegar, a TI pode especificar a parte técnica (campos, fluxo, PDF), mas **não deve publicar** os modelos novos em produção.

> **Variáveis identificadas nos modelos atuais (campos em branco):**
>
> | Campo | CLT | PJ |
> |---|---|---|
> | CNPJ e sede da VERTICALPARTS | ✔ | ✔ |
> | Nome, CPF, cargo/setor do Colaborador | ✔ | — |
> | Razão social, CNPJ, sede da CONTRATADA | — | ✔ |
> | Representante legal da CONTRATADA e CPF | — | ✔ |
> | Contrato Principal (nº/data) | — | ✔ |
> | Nome e CPF do USUÁRIO | — | ✔ |
> | Tabela de equipamentos (marca/modelo, série, patrimônio, estado) | ✔ | ✔ |
> | Data da entrega | ✔ | ✔ |
> | Local habitual de uso/guarda | ✔ (endereço do home office) | ✔ (inclusive endereço externo) |
> | Condições/ressalvas ou observações na entrega | ✔ | ✔ ("nenhuma", se não houver) |
> | Contato de privacidade | — | ✔ (cl. 5.4) |
> | Local e data da assinatura | ✔ | ✔ |
> | Signatário pela VERTICALPARTS (nome, CPF) | ✔ | ✔ |
> | Testemunhas 1 e 2 (nome, CPF) | ✔ | ✔ |
> | Anexo 1 — fotos | ✔ | ✔ |
> | Anexo 2 — registro de substituição, acréscimo e devolução | — | ✔ (citado, mas ausente) |
>
> **Item 4 (responsável pela aprovação de novas versões):** **⚠ PENDENTE.**

