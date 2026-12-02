# Órbita 088

**Cardápio digital e preparação de pedidos para uma hamburgueria de Tianguá, Ceará.**

![HTML5](https://img.shields.io/badge/HTML5-1B1918?style=flat-square&logo=html5&logoColor=FF8A24)
![CSS3](https://img.shields.io/badge/CSS3-1B1918?style=flat-square&logoColor=F3D58A)
![JavaScript](https://img.shields.io/badge/JavaScript-1B1918?style=flat-square&logo=javascript&logoColor=F3D58A)

A aplicação permite consultar o cardápio, personalizar lanches e montar um pedido com os dados de entrega ou retirada. O cliente revisa os valores no carrinho e recebe uma mensagem pronta para enviar pelo WhatsApp. O projeto integra o portfólio RF.dev e reúne interface responsiva, regras de checkout e integração com o canal de atendimento da hamburgueria.

**Status da V8.10** · Em desenvolvimento e homologação, sem autorização para operação comercial. Antes da operação comercial, a hamburgueria precisa validar catálogo, imagens, preços, taxas, horários e número de atendimento, além de homologar o recebimento de pedidos pelo WhatsApp. A disponibilidade pública da demonstração ainda não foi confirmada.

## Funcionalidades

- **Cardápio responsivo** com navegação por categorias fixa durante a rolagem, pesquisa de produtos e botão de voltar ao topo.
- **Carrinho persistente e sincronizado** entre abas da mesma origem. Alterações simultâneas são aplicadas à revisão mais recente. Em caso de conflito, a interface solicita revisão e mantém rascunhos de observações disponíveis para recuperação.
- **Agrupamento por produto e variação** com uma foto, um controle de quantidade e um subtotal por card. Unidades do mesmo grupo podem ter preços e observações diferentes. Ao reduzir um grupo com personalizações diferentes, o carrinho pede que o cliente escolha qual unidade remover.
- **Personalização por unidade** com observações individuais e 42 adicionais cadastrados para hambúrgueres e sanduíches. Para grupos com mais de um lanche, **Personalizar unidades** abre os resumos e preços individuais. Uma lista de adicionais fica aberta por vez. Novas unidades começam sem adicionais nem observações.
- **Barra flutuante mobile** com quantidade, subtotal e atalho para o checkout. A barra aparece quando há itens e a gaveta está fechada, com transições de entrada e saída e ajuste da posição do botão de voltar ao topo.
- **Horário de funcionamento** das 18h às 02h no fuso de Fortaleza, com bloqueio da finalização enquanto a loja está fechada.
- **Entrega e retirada** com entrega restrita a Tianguá, validação dos campos de endereço e taxa estimada por região ou sob consulta. A retirada é isenta de taxa.
- **Pagamento** por Pix, cartão de crédito, cartão de débito ou dinheiro. No campo de troco, a digitação aceita somente os dígitos de 0 a 9, que representam centavos. Os separadores são inseridos pela máscara. Por exemplo, `5000` aparece como `R$ 50,00` imediatamente. Textos monetários colados, como `R$ 50,00` e `50.00`, preservam o valor indicado. Ao colar somente dígitos, aplica-se a regra de centavos. Uma colagem inválida é rejeitada e o valor anterior permanece no campo. O limite de R$ 1.000,00 é configurado pela constante `LIMITE_DINHEIRO_CENTAVOS`. O campo sinaliza valores inválidos, insuficientes ou acima do limite, inclusive quando a taxa de entrega está sob consulta.
- **Privacidade** com aviso no rodapé e antes da finalização, orientações sobre observações e controle para limpar o carrinho e o rascunho desta aba.
- **WhatsApp** com mensagem preenchida com itens, variações, adicionais, observações, valores e dados do pedido. O cliente pode reabrir o WhatsApp ou preparar e copiar o pedido para abrir a conversa sem dados do pedido na URL. Se a cópia automática falhar, o texto fica disponível para seleção manual. A confirmação do pedido cabe à hamburgueria após o envio da mensagem.

## Tecnologias

HTML5 e SVG estruturam a página e os ícones. CSS3 define o layout, os estados visuais e as animações. JavaScript nativo renderiza o catálogo e executa o checkout no navegador. O carrinho usa IndexedDB e a API Web Storage e a interface utiliza a fonte Montserrat, carregada pelo Google Fonts.

## Estrutura do projeto

```text
orbita-088/
├── css/
│   └── style.css
├── images/
│   ├── categorias/           # Imagens de navegação
│   ├── produtos/             # Imagens de itens do cardápio
│   ├── hero-burger.png       # Imagem de destaque
│   ├── mascote-orbi.svg      # Mascote
│   ├── produto-provisorio.png
│   └── …                     # Demais fotos armazenadas em images/
├── js/
│   ├── produtos.js
│   └── script.js
├── .gitignore
├── .prettierrc
├── index.html
├── privacidade.html
├── README.md
└── vercel.json
```

## Arquitetura

| Camada            | Responsabilidade                                                                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interface         | `index.html` fornece a estrutura do cardápio, do carrinho e do checkout. `js/script.js` renderiza os dados e conecta os controles aos eventos.                                                            |
| Estilos           | `css/style.css` define o layout responsivo e a paleta de preto `#090909`, grafite `#1B1918`, dourado `#F3D58A`, laranja `#FF8A24` e branco quente `#F7F3EB`.                                              |
| Catálogo          | `js/produtos.js` concentra produtos, categorias, imagens, preços, variações e adicionais.                                                                                                                 |
| Regras de negócio | `js/script.js` controla itens e quantidades, valida dados, aplica as regras de horário e entrega e calcula subtotais, taxas e troco.                                                                      |
| Armazenamento     | O IndexedDB serializa as gravações e mantém a revisão transacional. O `localStorage` mantém um espelho compatível com carrinhos anteriores, e o evento `storage` atualiza as demais abas na mesma origem. |
| Integração        | O checkout monta a mensagem, identifica unidades com a mesma personalização e abre um link `wa.me`. A mensagem de status indica a preparação e a tentativa de abertura.                                   |

Se o armazenamento falhar, o carrinho continua funcionando em memória na aba atual, com aviso de possível perda ao recarregar. Linhas válidas são recuperadas de carrinhos parcialmente corrompidos. Na V8.10, a recuperação grava somente a estrutura validada e remove as cópias brutas legadas. O armazenamento contém itens, IDs, quantidades, variantes, adicionais, observações e metadados de revisão. Os preços vêm do catálogo. Nome, endereço e pagamento do formulário ficam em memória. **Limpar carrinho e dados locais** sincroniza um carrinho vazio e limpa o rascunho da aba atual. Abas com versões anteriores devem ser recarregadas para participar da sincronização.

A aplicação é estática e roda diretamente no navegador, sem etapa de build ou servidor de aplicação.

## Instalação e execução

```bash
git clone https://github.com/RianFernandes69/orbita-088.git
cd orbita-088
git switch feature/privacidade-seguranca
```

**Com Live Server no VS Code** · Abra a pasta do projeto, instale a extensão Live Server e selecione **Open with Live Server** no menu de contexto de `index.html`.

**Com Python 3** · Execute `python3 -m http.server 8000` na raiz e acesse `http://localhost:8000`.

## Privacidade e segurança

O [aviso de privacidade](privacidade.html) explica quais dados são usados, como solicitar acesso, correção ou exclusão, o canal de teste e as pendências jurídicas. A retirada dispensa endereço. Observações são armazenadas com o item e devem conter apenas instruções de preparo. Os diagnósticos usam códigos fixos e dispensam dados do cliente.

A integração aceita somente um número brasileiro validado em um destino fixo HTTPS de `wa.me`. A finalização convencional inclui o texto codificado em um parâmetro da URL, que pode ficar no histórico ou nos registros de terceiros. **Preparar pedido para copiar** permite abrir a conversa sem o parâmetro e colar a mensagem diretamente. O envio e a confirmação ocorrem na conversa.

As observações são inseridas por `value` e `textContent`. Os demais fragmentos HTML são gerados pelo aplicativo com conteúdo textual escapado, IDs validados e imagens limitadas a caminhos locais. As validações do navegador ajudam a recuperar dados e evitar erros de uso. O preço e o pedido precisarão ser validados por um futuro back-end para resistir a adulterações deliberadas.

O `vercel.json` declara CSP restritiva com scripts da própria origem e acesso ao Google Fonts para estilos e fontes. Também configura bloqueio de iframe, `nosniff`, política de referenciador, permissões do navegador e HSTS de um ano para HTTPS. A política autoriza imagens locais e os SVGs embutidos usados pelos controles. A verificação foi feita com as mesmas regras num servidor local. A aplicação desses cabeçalhos na Vercel precisa ser verificada em um deploy de homologação autorizado.

## Qualidade e testes

A interface de adicionais usa checkboxes nativos com indicador de foco, navegação por teclado e retorno de foco ao confirmar. O painel recolhido sai da ordem de tabulação. A preferência por movimento reduzido desativa as transições e a rolagem suave da lista. Os cálculos usam valores inteiros em centavos e a exibição emprega o formato monetário brasileiro.

Na V8.10, o Playwright validou aviso e navegação por teclado, tentativa de inserir tags HTML nos campos, normalização de IndexedDB e localStorage, exclusão das cópias legadas, preços do catálogo, concorrência entre abas, links HTTPS e os dois modos de abertura do WhatsApp. O checkout com CSP foi verificado em 320, 375, 390, 430, 768, 1024 e 1440 px. As navegações para o WhatsApp foram interceptadas. Prettier, sintaxe JavaScript e `git diff --check` também foram executados.

Na V8.9.3, o Playwright verificou digitação por teclas, inserção de texto sem eventos de tecla, substituições com e sem `beforeinput` cancelável, colagem válida e inválida, atalhos, exclusão e validação final com valores inseridos diretamente no campo.

Na V8.9.2, os testes com Playwright cobriram digitação progressiva, atributo de teclado numérico em emulação mobile, seleção, exclusão, colagem nativa, limites monetários e cálculo do troco entre 320 e 1440 px. Também foram testados campos obrigatórios, endereço inválido, opções indisponíveis, recuperação de carrinho, concorrência entre abas, catálogo indisponível e falhas na abertura do WhatsApp e na cópia do pedido. Os diagnósticos técnicos usam códigos fixos, sem registrar dados pessoais ou o conteúdo do pedido.

Na V8.9.1, o Playwright verificou a edição e a colagem no campo de troco, a formatação ao perder o foco e os valores abaixo, no e acima do limite, incluindo `999,99`, `1.000,00`, `1.000,01` e `50000000`. Também foram verificados valores inválidos e insuficientes com taxa de entrega sob consulta.

Na homologação da V8.9, foram executadas as seguintes verificações:

- Chromium com Playwright em 320, 375, 390, 430, 768, 1024 e 1440 px. Foram verificados os formatos monetários, a edição por teclado, valores inválidos e insuficientes, troco, cópia manual e funcionamento do checkout sem rolagem horizontal.
- Colagem dos seis formatos solicitados pelo teclado, cópia para a área de transferência e navegação do WhatsApp interceptada. Também foram simulados bloqueio de abertura e recusa da cópia automática. Nenhum pedido real foi enviado.
- Três abas com adições e personalizações simultâneas, atualização via `storage`, conflito de observações, proteção contra limpeza desatualizada e preservação dos IDs.
- Migração de carrinhos antigos, recuperação de registros válidos, cópia de dados inválidos e comportamento em memória com permissões de armazenamento bloqueadas ou quota excedida.
- Regressão de agrupamento, personalização, variações, remoção seletiva, persistência, entrega, retirada e mensagens. Console sem erros nos cenários cobertos, sintaxe JavaScript, Prettier nos arquivos modificados e `git diff --check`.

A homologação comercial e o recebimento de um pedido real pelo WhatsApp continuam pendentes.

## Histórico de versões

| Versão                                                                 | Mudanças                                                                                                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| V8.10                                                                  | Aviso de privacidade, redução de dados no armazenamento, abertura opcional do WhatsApp sem texto na URL e cabeçalhos de segurança.       |
| [V8.9.3](https://github.com/RianFernandes69/orbita-088/commit/b8b02fa) | Restrição da digitação do troco aos dígitos de 0 a 9, rejeição de colagens inválidas e validação final do formato.                       |
| [V8.9.2](https://github.com/RianFernandes69/orbita-088/commit/dacbba7) | Máscara monetária em tempo real, validação junto aos campos e recuperação de falhas do carrinho e do checkout.                           |
| [V8.9.1](https://github.com/RianFernandes69/orbita-088/commit/edbf591) | Limite configurável para o valor em dinheiro, mensagem específica acima do limite e formatação brasileira ao sair do campo.              |
| [V8.9](https://github.com/RianFernandes69/orbita-088/commit/73fc58d)   | Entrada monetária, sincronização entre abas, recuperação do carrinho e alternativas para abrir ou copiar o pedido do WhatsApp.           |
| [V8.8.2](https://github.com/RianFernandes69/orbita-088/commit/8df0dd0) | Agrupamento por produto e variação, personalização e remoção por unidade, migração do carrinho e identificação das unidades no WhatsApp. |
| [V8.8.1](https://github.com/RianFernandes69/orbita-088/commit/9daeb0c) | Redesign dos adicionais, resumo por item, refinamento da barra flutuante e reescrita da documentação.                                    |
| [V8.8](https://github.com/RianFernandes69/orbita-088/commit/86b0dca)   | Integração dos adicionais ao carrinho e introdução da barra de finalização mobile.                                                       |
| [V8.7.2](https://github.com/RianFernandes69/orbita-088/commit/32f2d50) | Melhorias no checkout, nas validações e no rodapé RF.dev.                                                                                |
| [V8.6.1](https://github.com/RianFernandes69/orbita-088/commit/ce77d01) | Entrega, retirada e validação da cidade.                                                                                                 |
| [V8.5.1](https://github.com/RianFernandes69/orbita-088/commit/20c0044) | Controle de horário de funcionamento e organização do código.                                                                            |
| [V8.4.1](https://github.com/RianFernandes69/orbita-088/commit/1b5b1e9) | Melhorias no carrinho, agrupamento, observações e responsividade.                                                                        |

## Roadmap

- Melhorar a confiabilidade do checkout e ampliar a cobertura com testes automatizados.
- Validar com o proprietário a identificação do controlador, bases legais, prazos de retenção, canal definitivo e procedimento de atendimento a titulares.
- Conferir os cabeçalhos em um deploy de homologação e validar o fluxo comercial de recebimento de pedidos.
- Transferir validação de preços e pedidos para o back-end.
- Otimizar desempenho, acessibilidade e SEO.
- Desenvolver o painel administrativo V9.0.
- Implementar uma API com Python e FastAPI e persistência em PostgreSQL.
- Implementar autenticação e permissões de acesso.

## Autoria

Desenvolvido individualmente por **Rian Fernandes** · **RF.dev** · [GitHub](https://github.com/RianFernandes69)
