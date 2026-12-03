# Esboço para análise do Jurídico — Termos CLT/PJ e co-responsabilidade

> **Natureza deste documento:** esboço de trabalho preparado pela equipe de TI para o Jurídico da VerticalParts. **Não é parecer nem texto contratual.** Lista o que o sistema pretende fazer (issues #61 e #62) e as perguntas que só o Jurídico pode decidir. Os textos oficiais dos termos são os `.docx` anexados à issue #61 e não são reproduzidos aqui. Nenhum dado pessoal real consta neste arquivo.

## 1. O que o sistema pretende fazer (resumo)
1. Dois modelos de termo: **CLT** (empregado) e **PJ** (CONTRATADA + USUÁRIO interveniente), cada um com versão própria.
2. Emissão em **PDF**, com cabeçalho oficial em todas as páginas, tabela de equipamentos (item, marca/modelo, série, patrimônio, estado) e fotos no Anexo 1.
3. **Assinatura eletrônica sem login**: link único por pessoa (WhatsApp ou e-mail), assinatura desenhada na tela, com registro de nome digitado, CPF/RG, data/hora, IP e navegador, e **hash SHA-256** do documento.
4. **Co-responsabilidade**: de 1 a 4 pessoas assinam o mesmo termo para o mesmo conjunto de equipamentos; o termo só conclui quando todos assinarem.
5. Termo assinado **não pode ser alterado**; exclusão é lógica, com motivo, e o registro é **guardado por 5 anos** (regra já em produção).

## 2. Perguntas para o Jurídico

### A. Validade da assinatura eletrônica
- A assinatura desenhada + dados de identificação (nome, CPF, IP, navegador, data/hora, hash) é **suficiente** para este tipo de documento, ou o Jurídico exige outro nível (ex.: assinatura avançada/qualificada, código de confirmação por SMS/e-mail, ICP-Brasil)?
- A comprovação de **quem** estava com o aparelho no momento da assinatura é suficiente só com o link enviado ao telefone cadastrado? Quer verificação adicional (código de uso único)?
- O texto deve declarar expressamente a aceitação do meio eletrônico? Se sim, qual redação?

### B. Termo CLT (empregado)
- Quais cláusulas sobre **responsabilidade por dano, perda, roubo e mau uso** são permitidas? Em especial, a previsão de **desconto em folha** só é válida em caso de dolo ou com acordo prévio e expresso? Qual redação o Jurídico adota?
- O texto atual distingue **culpa, negligência e dolo**? O Jurídico quer manter essa gradação no modelo?
- Devolução ao desligamento: prazo, estado esperado do equipamento e consequências.

### C. Termo PJ (prestador de serviços)
- Como o termo se vincula ao **contrato principal** (número e data)? Esses campos são obrigatórios?
- Papel do **USUÁRIO interveniente** (pessoa física que usa o equipamento em nome da CONTRATADA): quais obrigações ele assume pessoalmente e quais ficam com a CONTRATADA?
- Quem responde por dano ou perda, a CONTRATADA, o USUÁRIO ou ambos, e em que termos?

### D. Co-responsabilidade (equipamento usado por até 4 pessoas)
- A responsabilidade é **solidária**, **proporcional** ao uso ou **individual por período**? O texto precisa de uma cláusula específica para uso compartilhado/em escala?
- Se uma pessoa **não assinar** (recusa, ausência, expiração do link), o termo concluído com as demais vale? Ou o equipamento fica **bloqueado para entrega** até todos assinarem (comportamento proposto)?
- Pode um mesmo termo misturar pessoas CLT e PJ? A proposta atual é **um tipo por termo**; confirmar.
- Como registrar **quem estava com o equipamento em cada data** para fins de cobrança de dano? O histórico de ativos pode servir de prova ou é preciso um registro de turnos?

### E. LGPD e dados pessoais
- Base legal e finalidade para tratar **CPF/RG, telefone, IP, navegador e imagem da assinatura**. Qual a redação do aviso de privacidade que aparece na página do link?
- **Prazo de retenção:** hoje 5 anos após a exclusão lógica. O Jurídico confirma esse prazo, ou quer outro (ex.: vinculado ao fim do vínculo ou à prescrição aplicável)?
- Quem é o **contato de privacidade** a exibir no termo PJ (campo da contratante)?
- **Fotos do equipamento** podem conter pessoas ou ambientes. Há restrição de uso?
- Compartilhamento do mesmo e-mail por duas pessoas (alerta previsto no sistema): existe risco a tratar?

### F. Documento e cabeçalho
- Os dados fixos da contratante (CNPJ, endereço da sede, cabeçalho oficial, rodapé) estão aprovados? Quem os mantém atualizados?
- Alteração de texto depois de emitido: confirmar que termos já emitidos **mantêm a versão** com que foram assinados (comportamento atual).
- O PDF deve trazer aviso de que a versão válida é a armazenada no sistema, com o hash para conferência?

## 3. O que a TI precisa de volta
1. Resposta (ou decisão) para cada pergunta acima, mesmo que seja "manter como está".
2. Os `.docx` finais aprovados de **CLT** e **PJ**, com as variáveis marcadas.
3. Redação aprovada do **aviso de privacidade** e da **cláusula de co-responsabilidade**.
4. Indicação do responsável que aprova novas versões dos modelos.

Enquanto isso não chegar, a TI pode especificar a parte técnica (campos, fluxo, PDF), mas **não deve publicar** os modelos novos em produção.
