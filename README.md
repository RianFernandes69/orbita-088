# Órbita 088

**Cardápio digital e preparação de pedidos para uma hamburgueria de Tianguá, Ceará.**

![HTML5](https://img.shields.io/badge/HTML5-1B1918?style=flat-square&logo=html5&logoColor=FF8A24)
![CSS3](https://img.shields.io/badge/CSS3-1B1918?style=flat-square&logoColor=F3D58A)
![JavaScript](https://img.shields.io/badge/JavaScript-1B1918?style=flat-square&logo=javascript&logoColor=F3D58A)

A aplicação permite consultar o cardápio, personalizar lanches e montar um pedido com os dados de entrega ou retirada. O cliente revisa os valores no carrinho e recebe uma mensagem pronta para enviar pelo WhatsApp. O projeto integra o portfólio RF.dev e reúne interface responsiva, regras de checkout e integração com o canal de atendimento da hamburgueria.

**Status da V8.8.1** · Em desenvolvimento e homologação. Antes da operação comercial, a hamburgueria precisa validar catálogo, imagens, preços, taxas, horários e número de atendimento, além de homologar o recebimento de pedidos pelo WhatsApp. A disponibilidade pública da demonstração ainda não foi confirmada.

## Funcionalidades

- **Cardápio responsivo** com navegação por categorias fixa durante a rolagem, pesquisa de produtos e botão de voltar ao topo.
- **Carrinho persistente** no navegador, com ajuste de quantidades, remoção de itens e limpeza do pedido.
- **Personalização por item** com variações de produtos, observações individuais e 42 adicionais cadastrados para hambúrgueres e sanduíches. Cada lanche pode ter escolhas próprias. A lista de adicionais inicia recolhida, tem rolagem interna e mostra o total por unidade, a quantidade selecionada e um resumo das escolhas.
- **Barra flutuante mobile** com quantidade, subtotal e atalho para o checkout. A barra aparece quando há itens e a gaveta está fechada, com transições de entrada e saída e ajuste da posição do botão de voltar ao topo.
- **Horário de funcionamento** das 18h às 02h no fuso de Fortaleza, com bloqueio da finalização enquanto a loja está fechada.
- **Entrega e retirada** com entrega restrita a Tianguá, validação dos campos de endereço e taxa estimada por região ou sob consulta. A retirada é isenta de taxa.
- **Pagamento** por Pix, cartão de crédito, cartão de débito ou dinheiro. O checkout registra a forma escolhida e calcula o troco automaticamente quando o valor final está disponível.
- **WhatsApp** com mensagem preenchida com itens, variações, adicionais, observações, valores e dados do pedido. O cliente confirma o envio na conversa.

## Tecnologias

HTML5 e SVG estruturam a página e os ícones. CSS3 define o layout, os estados visuais e as animações. JavaScript nativo renderiza o catálogo e executa o checkout no navegador. O carrinho usa a API Web Storage e a interface utiliza a fonte Montserrat, carregada pelo Google Fonts.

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
└── README.md
```

## Arquitetura

| Camada            | Responsabilidade                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Interface         | `index.html` fornece a estrutura do cardápio, do carrinho e do checkout. `js/script.js` renderiza os dados e conecta os controles aos eventos.               |
| Estilos           | `css/style.css` define o layout responsivo e a paleta de preto `#090909`, grafite `#1B1918`, dourado `#F3D58A`, laranja `#FF8A24` e branco quente `#F7F3EB`. |
| Catálogo          | `js/produtos.js` concentra produtos, categorias, imagens, preços, variações e adicionais.                                                                    |
| Regras de negócio | `js/script.js` controla itens e quantidades, valida dados, aplica as regras de horário e entrega e calcula subtotais, taxas e troco.                         |
| Armazenamento     | O estado dos itens, incluindo personalizações e observações, é gravado em `localStorage` e restaurado ao recarregar a página na mesma origem.                |
| Integração        | O checkout monta a mensagem do pedido e abre um link `wa.me` com o texto codificado.                                                                         |

A aplicação é estática e roda diretamente no navegador, sem etapa de build ou servidor de aplicação.

## Instalação e execução

```bash
git clone https://github.com/RianFernandes69/orbita-088.git
cd orbita-088
git switch feature/adicionais-carrinho
```

**Com Live Server no VS Code** · Abra a pasta do projeto, instale a extensão Live Server e selecione **Open with Live Server** no menu de contexto de `index.html`.

**Com Python 3** · Execute `python3 -m http.server 8000` na raiz e acesse `http://localhost:8000`.

## Qualidade e testes

A interface de adicionais usa checkboxes nativos com indicador de foco, navegação por teclado e retorno de foco ao confirmar. O painel recolhido sai da ordem de tabulação. A preferência por movimento reduzido desativa as transições e a rolagem suave da lista. Os cálculos usam valores inteiros em centavos e a exibição emprega o formato monetário brasileiro.

Na homologação da V8.8.1, foram executadas as seguintes verificações:

- Chromium com Playwright em 320, 375, 390, 430, 768, 1024 e 1440 px. As verificações cobriram largura da página, rolagem interna, alinhamento de nomes e preços, navegação por teclado, expansão, confirmação, remoção, persistência e atualização de valores.
- Barra mobile, botão de voltar ao topo e bloqueio com a loja fechada, com horário controlado durante os testes. A preferência por movimento reduzido foi verificada em 390 e 1440 px.
- Busca, variação de preço, validação de cidade, entrega, retirada e troco. A abertura do WhatsApp foi interceptada para validar o link e a mensagem gerada, sem envio de pedido.
- Console do navegador, sintaxe dos dois arquivos JavaScript, formatação com Prettier e espaços em branco com `git diff --check`.

## Histórico de versões

| Versão                                                                 | Mudanças                                                                                              |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| V8.8.1                                                                 | Redesign dos adicionais, resumo por item, refinamento da barra flutuante e reescrita da documentação. |
| [V8.8](https://github.com/RianFernandes69/orbita-088/commit/86b0dca)   | Integração dos adicionais ao carrinho e introdução da barra de finalização mobile.                    |
| [V8.7.2](https://github.com/RianFernandes69/orbita-088/commit/32f2d50) | Melhorias no checkout, nas validações e no rodapé RF.dev.                                             |
| [V8.6.1](https://github.com/RianFernandes69/orbita-088/commit/ce77d01) | Entrega, retirada e validação da cidade.                                                              |
| [V8.5.1](https://github.com/RianFernandes69/orbita-088/commit/20c0044) | Controle de horário de funcionamento e organização do código.                                         |
| [V8.4.1](https://github.com/RianFernandes69/orbita-088/commit/1b5b1e9) | Melhorias no carrinho, agrupamento, observações e responsividade.                                     |

## Roadmap

- Melhorar a confiabilidade do checkout e ampliar a cobertura com testes automatizados.
- Definir práticas de privacidade e adequação à LGPD.
- Otimizar desempenho, acessibilidade e SEO.
- Desenvolver o painel administrativo V9.0.
- Implementar uma API com Python e FastAPI e persistência em PostgreSQL.
- Implementar autenticação e permissões de acesso.

## Autoria

Desenvolvido individualmente por **Rian Fernandes** · **RF.dev** · [GitHub](https://github.com/RianFernandes69)
