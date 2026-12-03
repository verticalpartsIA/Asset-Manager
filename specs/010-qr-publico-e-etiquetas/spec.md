# Especificação: QR Code com página pública protegida e etiquetas automáticas (issue #60)

## Contexto e Objetivo
- Hoje o QR de cada ativo leva a uma tela interna que exige login, o que inviabiliza a etiqueta física. As etiquetas "Cuida que Dura" ainda são montadas à mão no Canva.
- Objetivo: ao escanear o QR, qualquer pessoa vê uma página pública, simples e **difícil de copiar**, com poucos dados; e o sistema **gera sozinho** a etiqueta de cada ativo, em tamanho pequeno ou grande, reimprimível a qualquer momento com o mesmo QR.
- Observação: o texto da issue termina na lista de dados da página pública. O requisito de proteção contra cópia e o formato das etiquetas vêm dos objetivos da issue; os detalhes estão nas perguntas abaixo.

## Perfis afetados
- **Público sem login**: lê a página pública do ativo.
- **Administrador e Técnico**: escolhem o tamanho e geram/reimprimem etiquetas (mesma permissão de "Gerar etiqueta/QR" de hoje).
- **Usuário**: não gera etiquetas. Se a spec 007 for implementada, "Gerar etiqueta/QR" vira uma ação controlável por módulo.

## Requisitos Funcionais (FR)
### Página pública
- [FR01]: O QR aponta para uma página pública sem login, que não usa o layout nem o menu do sistema, é somente leitura e funciona bem no celular.
- [FR02]: O endereço usa um **código público aleatório e não sequencial**, para impedir que alguém troque 003 por 004 e veja outros ativos. O UID aparece na página mas nunca no endereço novo.
- [FR03]: O código público é **permanente**: não muda quando o ativo é editado, trocado de tipo ou descartado, nem é reaproveitado por outro ativo. QRs já impressos continuam valendo.
- [FR04]: Dados exibidos (lista fechada): UID completo; nº da etiqueta (ex.: Nº003); tipo; marca/modelo; departamento (oculto se descartado); colaborador, só primeiro e último nome (oculto se descartado); status; data da manutenção ou do descarte (só nesses dois status).
- [FR05]: Nunca exibidos: número de série, motivo de manutenção/descarte, previsão de retorno, observações internas, histórico, termos, e-mail/telefone, dados de suporte.
- [FR06]: Ativo **descartado** ou **em manutenção** mostra uma mensagem amigável com a data, sem o motivo.
- [FR07]: A página dificulta ao máximo a cópia dos dados exibidos (ver pergunta C1) e não permite listar nem pesquisar outros ativos. Código inexistente mostra "Ativo não encontrado" sem pista de que outros existem.
- [FR08]: Tentativas em massa de adivinhar códigos são limitadas.

### Etiquetas
- [FR09]: O sistema gera automaticamente a etiqueta de **cada ativo**, inclusive os já cadastrados, no padrão visual do Canva ("Cuida que Dura", QR único e "Nº"), na identidade visual do sistema.
- [FR10]: Dois tamanhos: **pequeno** (quadrado) e **grande** (retangular). O tamanho é escolhido por ativo e pode ser mudado.
- [FR11]: Impressão em folha A4 comum, com várias etiquetas por folha (impressão individual e em lote).
- [FR12]: Reimpressão a qualquer momento, inclusive de ativos descartados, sempre com o mesmo QR.
- [FR13]: O modal "QR Code do Ativo" (Fechar, Copiar QR, Imprimir) passa a mostrar a etiqueta pronta e o QR com o endereço público.
- [FR14]: Quando um ativo novo é criado, sua etiqueta fica disponível automaticamente.
- [FR15]: Log do Sistema registra geração, troca de tamanho e impressão de etiqueta.

## Regras de Negócio
- Só a lista fechada de campos sai na página pública; qualquer campo novo no ativo fica oculto por padrão.
- O endereço antigo (rota interna com UID) continua exigindo login.
- Cópia nunca pode ser impedida por completo (captura de tela, foto); o objetivo é dificultar a cópia casual e a extração automática.

## Fora do Escopo (Out of Scope)
- Leitor de QR dentro do sistema; QR para colaboradores ou termos.
- Mostrar histórico, fotos ou dados do colaborador além do nome na página pública.
- Impressoras térmicas ou formatos de etiqueta além dos dois tamanhos.
- Regenerar ou trocar o código público de um ativo.

## Cenários de Aceitação
1. Dado um QR escaneado sem login, então a página pública do ativo abre com os campos permitidos e nada mais.
2. Dado o endereço com um código alterado, então aparece "Ativo não encontrado".
3. Dado um ativo alocado a "Amanda Cristina Silva", então a página mostra "Amanda Silva".
4. Dado um ativo descartado, então a página mostra o aviso amigável com a data, sem departamento, colaborador nem motivo.
5. Dado um ativo em manutenção, então mostra "em manutenção desde <data>", sem motivo nem previsão.
6. Dado o ativo editado, trocado de tipo ou descartado, então o QR impresso antes continua levando à mesma página.
7. Dado um ativo existente sem etiqueta, então a etiqueta é gerada no tamanho padrão e pode ser trocada para o outro tamanho.
8. Dado um ativo descartado, então a etiqueta pode ser reimpressa com o mesmo QR.
9. Dada uma tentativa de acesso em massa com códigos aleatórios, então é bloqueada após poucas tentativas.
10. Dado um Usuário comum, então não vê o botão de gerar etiqueta.

## Perguntas para o /clarify
- C1. Como "dificultar a cópia": bloquear seleção/clique direito e impressão, texto como imagem, marca d'água? Aceita-se que captura de tela não é evitável?
- C2. Padrão visual: pode enviar o arquivo do Canva (imagem 2) ou as medidas exatas de cada tamanho (largura, altura, etiquetas por folha)?
- C3. Qual tamanho é o padrão para cada tipo de ativo (ex.: celular → pequeno, notebook → grande)?
- C4. O "Nº" da etiqueta é o final do UID (003) ou uma numeração própria?
- C5. Endereço público: quer um endereço curto dedicado (ex.: subdomínio) para o QR ficar menor?
- C6. Etiquetas dos ativos já cadastrados: geração em lote com revisão antes de imprimir?
