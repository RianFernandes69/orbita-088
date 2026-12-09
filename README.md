# Órbita 088

**Cardápio digital e preparação de pedidos para uma hamburgueria de Tianguá, Ceará.**

![HTML5](https://img.shields.io/badge/HTML5-1B1918?style=flat-square&logo=html5&logoColor=FF8A24)
![CSS3](https://img.shields.io/badge/CSS3-1B1918?style=flat-square&logoColor=F3D58A)
![JavaScript](https://img.shields.io/badge/JavaScript-1B1918?style=flat-square&logo=javascript&logoColor=F3D58A)

A aplicação permite consultar o cardápio, personalizar lanches e montar um pedido com os dados de entrega ou retirada. O cliente revisa os valores no carrinho e recebe uma mensagem pronta para enviar pelo WhatsApp. O projeto integra o portfólio RF.dev e reúne interface responsiva, regras de checkout e integração com o canal de atendimento da hamburgueria.

**Status da V8.12.11** · A operação comercial permanece em homologação. Antes da operação comercial, a hamburgueria precisa validar catálogo, imagens, preços, taxas, horários e número de atendimento, além de homologar o recebimento de pedidos pelo WhatsApp. [Site público](https://orbita088.vercel.app/)

## Navegação e Fluxo V13

O menu acompanha Início, Cardápio, Sobre e Contato na rolagem manual. Ao clicar, mantém a seção escolhida mesmo quando Sobre e Contato chegam à mesma posição. A abertura usa o Fluxo V13, com sete feixes em um ciclo de 5 segundos. A preferência por movimento reduzido mantém o anel estático. O cardápio lê os produtos e calcula os pedidos no navegador. [Arquitetura](docs/arquitetura.md) · [Histórico de versões](CHANGELOG.md)

No celular, o menu abre abaixo da busca e permite rolar até Contato quando a altura da janela é reduzida.

A faixa de benefícios começa imediatamente abaixo da Hero e ocupa toda a largura da página. Em telas ultralargas, a sequência se repete mais vezes para manter os itens próximos. A faixa combina um feixe dourado na superfície e linhas de luz nas bordas. No mobile, o intervalo após os botões da Hero fica em torno de 22 px. No celular, a rolagem é mais lenta. Clique ou toque na própria faixa para pausar e retomar. Pelo teclado, use Tab para focar a faixa e Espaço para alternar. A preferência por movimento reduzido mantém a lista estática e desativa os feixes animados.

Na seção Sobre, o Orbi flutua com sombra sincronizada, órbita a 1,3× e pulsos na antena. O mascote reage ao cursor e ao toque, e seus efeitos pausam fora da tela. [Implementação e validação](docs/arquitetura.md#mascote-orbi)

**Descubra sua órbita** sugere um hambúrguer em duas perguntas, com progresso segmentado, órbitas contínuas, escolhas destacadas e a foto original do produto. Em desktop, a recomendação e a confirmação aparecem lado a lado. Na experiência completa, o cliente escolhe a marca e o volume do refrigerante e confere os itens e o total antes de confirmar a adição ao carrinho.

## Funcionalidades

- **Cardápio responsivo** com navegação por categorias fixa durante a rolagem, ícones gastronômicos em SVG e pesquisa de produtos e botão de voltar ao topo.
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

HTML5 e SVG estruturam a página e os ícones. CSS3 define o layout, os estados visuais e as animações. JavaScript nativo renderiza o catálogo e executa o checkout no navegador. O carrinho usa IndexedDB e a API Web Storage e a interface utiliza Montserrat WOFF2 local, distribuída sob a [SIL Open Font License 1.1](fonts/v811/OFL.txt).

## Estrutura do projeto

```text
orbita-088/
├── css/
│   ├── base.css
│   ├── checkout.css
│   └── style.css
├── images/
│   ├── categorias/           # Imagens de navegação
│   ├── produtos/             # Imagens de itens do cardápio
│   ├── v811/hero-burger-sem-anel.webp  # Imagem de destaque
│   ├── mascote-orbi.svg      # Mascote
│   ├── produto-provisorio.png
│   ├── v811/                 # Variantes WebP da V8.11
│   └── …                     # Fotografias e demais originais preservados
├── fonts/
│   └── v811/                  # Montserrat WOFF2 e licença
├── js/
│   ├── dados/
│   ├── interface/
│   ├── produtos.js
│   └── script.js
├── docs/
├── tests/
├── tools/
├── .github/workflows/
├── package.json
├── package-lock.json
├── .gitignore
├── .prettierrc
├── index.html
├── privacidade.html
├── README.md
├── robots.txt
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

A V8.12 organiza o JavaScript em módulos ES nativos, com regras, dados e interface separados. `js/script.js` conecta os controladores. A [documentação de arquitetura](docs/arquitetura.md) descreve o grafo de responsabilidades, os registros de dados, as decisões de migração e os pontos de integração com FastAPI e PostgreSQL.

## Instalação e execução

```bash
git clone https://github.com/RianFernandes69/orbita-088.git
cd orbita-088
git switch feature/arquitetura-testes
```

**Com Live Server no VS Code** · Abra a pasta do projeto, instale a extensão Live Server e selecione **Open with Live Server** no menu de contexto de `index.html`.

**Com Python 3** · Execute `python3 -m http.server 8000` na raiz e acesse `http://localhost:8000`.

## Privacidade e segurança

O [aviso de privacidade](privacidade.html) explica quais dados são usados, como solicitar acesso, correção ou exclusão, o canal de teste e as pendências jurídicas. A retirada dispensa endereço. Observações são armazenadas com o item e devem conter apenas instruções de preparo. Os diagnósticos usam códigos fixos e dispensam dados do cliente.

A integração aceita somente um número brasileiro validado em um destino fixo HTTPS de `wa.me`. A finalização convencional inclui o texto codificado em um parâmetro da URL, que pode ficar no histórico ou nos registros de terceiros. **Prefiro copiar meu pedido** permite abrir a conversa sem o parâmetro e colar a mensagem diretamente. O envio e a confirmação ocorrem na conversa.

As observações são inseridas por `value` e `textContent`. Os demais fragmentos HTML são gerados pelo aplicativo com conteúdo textual escapado, IDs validados e imagens limitadas a caminhos locais. As validações do navegador ajudam a recuperar dados e evitar erros de uso. O preço e o pedido precisarão ser validados por um futuro back-end para resistir a adulterações deliberadas.

O `vercel.json` declara CSP restritiva com scripts, estilos e fontes da própria origem. Também configura bloqueio de iframe, `nosniff`, política de referenciador, permissões do navegador e HSTS de um ano para HTTPS. A política autoriza imagens locais e os SVGs embutidos usados pelos controles. A verificação foi feita com as mesmas regras num servidor local. A aplicação desses cabeçalhos na Vercel precisa ser verificada em um deploy de homologação autorizado.

### Comandos de desenvolvimento

Com Node.js 24 e npm:

```bash
npm ci
npx playwright install chromium
npm run dev
```

O servidor de desenvolvimento abre em `http://127.0.0.1:4173` e reproduz os cabeçalhos locais do `vercel.json`. Os módulos ES precisam de HTTP. Live Server e outros servidores estáticos podem servir os arquivos diretamente.

| Comando                    | Verificação                                                |
| -------------------------- | ---------------------------------------------------------- |
| `npm run syntax`           | Sintaxe dos módulos, ferramentas e testes                  |
| `npm run lint`             | ESLint                                                     |
| `npm run format:check`     | Prettier                                                   |
| `npm run test:unit`        | Testes de domínio com `node:test`                          |
| `npm run test:integration` | Persistência, recuperação, concorrência e cópia            |
| `npm run test:e2e`         | Fluxos em Chromium e auditorias com axe-core               |
| `npm run test:visual`      | Comparação com o commit `b2f20ce`, disponível no Git local |
| `npm test`                 | Testes unitários e projetos Playwright                     |

O workflow **Validação** roda em pushes e pull requests nas branches indicadas, usa Node 24, instala por `npm ci` e executa as verificações e os testes. Em caso de falha, guarda relatórios Playwright por sete dias. O workflow usa permissão de leitura e encerra execuções supersedidas.

## Imagens, carregamento e SEO

- A imagem principal tem variantes WebP de 480, 768 e 900 px, dimensões explícitas, `srcset`, prioridade alta e pré-carregamento responsivo. O catálogo carrega imagens fora da área inicial sob demanda, com dimensões ou proporção reservadas. A gaveta usa a variante menor.
- O inventário examinou 43 arquivos originais, cerca de 14,08 MB. Foram encontrados seis pares idênticos, incluindo cópias das categorias de bebidas, sucos e sobremesas em `images/produtos/`. O conjunto usado como fonte das variantes contém 15 imagens raster. Os demais arquivos foram mantidos, incluindo fotografias provisórias. Entre os originais fora da seleção ativa estão `gravidade-zero.jpg`, `alien.jpg` e `eclipse.jpg`, cada um com mais de 2 MB.
- Montserrat latina regular e itálica usa arquivos variáveis locais da distribuição Fontsource, versão 5.3.0, com os pesos 400 a 800 declarados em CSS. A fonte normal é pré-carregada e ambas usam `font-display: swap`.
- Os scripts usam `defer`. A filtragem reaproveita os elementos já renderizados e evita realinhamento síncrono. O menu atualiza a seção ativa somente quando ela muda, e a verificação periódica de horário só refaz a interface quando o estado da loja muda.
- As variantes e fontes usam pastas versionadas com cache imutável. O HTML é revalidado. Os endereços de CSS e JavaScript recebem a versão do release.
- O site inclui metadados Open Graph e Twitter, além de microdados Schema.org do tipo `Restaurant` com nome, cozinha e área atendida conhecidos. `robots.txt` permite ler o HTML, enquanto a meta e o cabeçalho `X-Robots-Tag` especificam `noindex, nofollow`. O sitemap, a URL canônica e a imagem absoluta de compartilhamento dependem da URL definitiva e da autorização comercial.

## Acessibilidade

O carrinho modal torna o fundo inerte, inclui links e campos na navegação por Tab, fecha com Escape e devolve o foco ao controle que o abriu. A quantidade de itens é anunciada por uma região de status em vez de reler a lista inteira. Também foram ajustados o contraste do estado **Adicionado** e do botão do WhatsApp, os nomes acessíveis dos controles, a hierarquia do rodapé e a área de toque do botão de fechar. As verificações têm as WCAG 2.2 AA como referência.

## Qualidade e testes

A interface de adicionais usa checkboxes nativos com indicador de foco, navegação por teclado e retorno de foco ao confirmar. O painel recolhido sai da ordem de tabulação. A preferência por movimento reduzido desativa as transições e a rolagem suave da lista. Os cálculos usam valores inteiros em centavos e a exibição emprega o formato monetário brasileiro.

### Resultados V8.11.5 → V8.12

A execução local aprovou 40 testes, com 13 unitários, 7 de integração, 18 E2E e 2 de comparação visual. O Playwright cobriu 320, 375, 390, 430, 768, 1024 e 1440 px. Os 20 quadros comparados em 390 e 1440 px ficaram dentro da tolerância, e o axe-core apontou zero violações nos cenários avaliados. A suíte interceptou as navegações para o WhatsApp. A cobertura de código não foi medida.

Medianas de três execuções intercaladas por versão, com Lighthouse 13.6.0, Chromium 156, perfil mobile, cache frio, gzip local, CPU simulada 4× mais lenta, RTT de 150 ms e vazão de 1,6 Mbit/s.

| Métrica              |  V8.11.5 |    V8.12 |
| -------------------- | -------: | -------: |
| Desempenho           |       99 |       97 |
| Acessibilidade       |      100 |      100 |
| Boas práticas        |      100 |      100 |
| SEO com noindex      |       66 |       66 |
| LCP                  |   2,03 s |   2,48 s |
| FCP                  |   1,17 s |   1,34 s |
| CLS                  |  0,00004 |  0,00023 |
| TBT                  |    92 ms |    63 ms |
| Imagens transferidas |  75,7 kB |  75,7 kB |
| Total transferido    | 214,5 kB | 237,8 kB |
| Requisições          |       10 |       29 |

O TBT mediano caiu 29 ms. As tarefas atribuídas ao script monolítico duraram de 96 a 159 ms na referência. Na V8.12, o relatório registrou tarefas menores distribuídas entre documento, catálogo e persistência. A atribuição do Lighthouse indica onde investigar e não estabelece causalidade. O LCP aumentou 0,45 s com a estrutura modular no laboratório e ficou abaixo de 2,5 s. A prioridade baixa do JavaScript e a concatenação experimental do CSS foram avaliadas sem adoção. Não há INP de campo nem medição na Vercel.

Na V8.11.5, o Playwright validou **Prefiro copiar meu pedido** em 320, 375, 390, 430, 768, 1024 e 1440 px. A ação manteve semântica de botão, foco visível, área de toque de 44 px e contraste mínimo de 8,46:1 quando habilitada. Foram testados o preparo por teclado, a cópia manual após falha da área de transferência e a abertura do WhatsApp sem texto na URL. O axe-core não apontou violações nos cenários verificados em 390 e 1440 px.

Na V8.11.4, o Playwright verificou o carrinho e o checkout em 320, 375, 390, 430, 768, 1024 e 1440 px. As miniaturas passaram de 42 × 42 para 72 × 72 px e continuam usando os WebP do catálogo. O botão do WhatsApp passou de 46–49 para 48 px de altura e o botão de cópia de 47–51 para 44 px. Ambos mantiveram a largura disponível e ficaram separados por 8 px. O texto coube em uma linha nas sete larguras e quebrou com ampliação do texto a 200% em 320 px. Foram verificados foco por teclado, contraste, estados desabilitados, mensagens e limpeza.

O axe-core verificou o checkout com pedido preparado em 390 e 1440 px, sem violações automatizadas. Em uma execução Lighthouse mobile por versão, no servidor local com gzip, o desempenho ficou em 96, a acessibilidade em 100, o LCP em 2,03 s e o CLS em 0,00004 nas duas versões. O TBT variou de 190 para 211 ms entre as duas execuções.

Na V8.11.3, o checkout passou a mostrar a retirada em uma linha e uma orientação curta por forma de pagamento. O aviso de que o site não processa pagamentos aparece uma única vez. O Playwright verificou as sete larguras, seleção por teclado, campos condicionais, cálculo de troco, validações e limpeza. No cenário de retirada com Pix, a altura combinada das seções de dados e pagamento caiu de 761 para 478 px em 390 px. Os alvos de seleção de entrega, retirada e pagamento mantiveram pelo menos 44 px de altura.

O axe-core verificou o checkout preenchido em 390 e 1440 px, sem violações automatizadas nesses cenários. Uma execução Lighthouse mobile por versão, em servidor local com gzip, marcou desempenho 95 → 96, LCP de 2,03 s em ambas e CLS de 0,00004 em ambas. A amostra é uma verificação de regressão laboratorial.

Na V8.11.2, o Playwright verificou o botão em 320, 375, 390, 430, 768, 1024 e 1440 px. O botão permaneceu centralizado, com texto em uma linha, área de toque de 44 px e contraste de 6,79:1. O foco por teclado e a limpeza do formulário, do IndexedDB e do localStorage também passaram.

Na V8.11.1, o Playwright validou o botão de limpeza em 320, 375, 390, 430, 768, 1024 e 1440 px. O texto coube em uma linha, o contraste medido foi de pelo menos 8,46:1 e o foco permaneceu visível. A ativação por teclado limpou o formulário e os itens no IndexedDB e no localStorage.

### Comparativo V8.10 → V8.11

Mediana de três navegações por versão no Lighthouse 13.6.0 com Chromium 156, preset mobile de 412 × 823, DPR 1,75 e cache frio. O Lighthouse simulou RTT de 150 ms, vazão de 1,6 Mbit/s e CPU 4× mais lenta. Ambas as versões rodaram no mesmo ambiente local, com gzip para HTML, CSS, JS e SVG.

| Métrica              |    V8.10 |    V8.11 |                             Variação |
| -------------------- | -------: | -------: | -----------------------------------: |
| Desempenho           |       81 |       98 |                           +17 pontos |
| Acessibilidade       |      100 |      100 |                              0 ponto |
| SEO                  |      100 |       66 | −34 pontos, por `noindex` deliberado |
| Boas práticas        |      100 |      100 |                              0 ponto |
| LCP                  |   4,80 s |   2,03 s |                               −57,7% |
| FCP                  |   1,53 s |   1,14 s |                               −25,7% |
| CLS                  |        0 |  0,00004 |                             +0,00004 |
| TBT                  |   115 ms |   138 ms |                               +20,0% |
| Imagens transferidas | 766,2 kB |  75,7 kB |                               −90,1% |
| Total transferido    | 898,8 kB | 214,3 kB |                               −76,2% |
| Requisições          |       11 |       10 |                                −9,1% |

O TBT variou de 108 a 290 ms na V8.10 e de 102 a 329 ms na V8.11. A mediana aumentou. Os resultados são laboratoriais, sem INP de campo. O Lighthouse penaliza o bloqueio de indexação intencional durante a homologação.

O axe-core 4.14.1 verificou catálogo, carrinho e aviso de privacidade em 390 e 1440 px. Na V8.10, identificou duas classes de falha: nome acessível diferente do texto visível e contraste de 3,03:1 no estado **Adicionado**. Os mesmos cenários tiveram zero violações automatizadas na V8.11. Leitores de tela e dispositivos físicos seguem pendentes.

Playwright também verificou foco e Escape, imagens e caminhos, CSP, fontes locais, cache, carregamento com latência de 150 ms e 400/200 kbit/s, além do checkout e do carrinho em 320, 375, 390, 430, 768, 1024 e 1440 px. As navegações para o WhatsApp foram interceptadas, sem envio de pedido. Foram executados `node --check`, Prettier e `git diff --check`. O servidor local reproduziu os cabeçalhos configurados. A validação na Vercel continua pendente.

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

| Versão                                                                  | Mudanças                                                                                                                                 |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| V8.12                                                                   | Módulos ES, divisão do CSS, testes permanentes e integração contínua.                                                                    |
| [V8.11.5](https://github.com/RianFernandes69/orbita-088/commit/b2f20ce) | Ação secundária de cópia com aparência de link e área de toque de 44 px.                                                                 |
| [V8.11.4](https://github.com/RianFernandes69/orbita-088/commit/e1b3737) | Miniaturas maiores no carrinho, ações finais alinhadas e avisos de pagamento e confirmação consolidados.                                 |
| [V8.11.3](https://github.com/RianFernandes69/orbita-088/commit/026074b) | Checkout mais compacto, com retirada em linha e orientação específica por modalidade de pagamento.                                       |
| [V8.11.2](https://github.com/RianFernandes69/orbita-088/commit/af99a48) | Botão de limpeza com fundo e borda em vermelho escuro e largura ajustada ao conteúdo.                                                    |
| [V8.11.1](https://github.com/RianFernandes69/orbita-088/commit/2b7d822) | Botão de limpeza com estilo secundário, contraste acessível, foco visível e área de toque de 44 px.                                      |
| [V8.11](https://github.com/RianFernandes69/orbita-088/commit/805781b)   | Imagens responsivas, Montserrat local, ajustes de acessibilidade, SEO para homologação e cache versionado.                               |
| [V8.10](https://github.com/RianFernandes69/orbita-088/commit/1844da1)   | Aviso de privacidade, redução de dados no armazenamento, abertura opcional do WhatsApp sem texto na URL e cabeçalhos de segurança.       |
| [V8.9.3](https://github.com/RianFernandes69/orbita-088/commit/b8b02fa)  | Restrição da digitação do troco aos dígitos de 0 a 9, rejeição de colagens inválidas e validação final do formato.                       |
| [V8.9.2](https://github.com/RianFernandes69/orbita-088/commit/dacbba7)  | Máscara monetária em tempo real, validação junto aos campos e recuperação de falhas do carrinho e do checkout.                           |
| [V8.9.1](https://github.com/RianFernandes69/orbita-088/commit/edbf591)  | Limite configurável para o valor em dinheiro, mensagem específica acima do limite e formatação brasileira ao sair do campo.              |
| [V8.9](https://github.com/RianFernandes69/orbita-088/commit/73fc58d)    | Entrada monetária, sincronização entre abas, recuperação do carrinho e alternativas para abrir ou copiar o pedido do WhatsApp.           |
| [V8.8.2](https://github.com/RianFernandes69/orbita-088/commit/8df0dd0)  | Agrupamento por produto e variação, personalização e remoção por unidade, migração do carrinho e identificação das unidades no WhatsApp. |
| [V8.8.1](https://github.com/RianFernandes69/orbita-088/commit/9daeb0c)  | Redesign dos adicionais, resumo por item, refinamento da barra flutuante e reescrita da documentação.                                    |
| [V8.8](https://github.com/RianFernandes69/orbita-088/commit/86b0dca)    | Integração dos adicionais ao carrinho e introdução da barra de finalização mobile.                                                       |
| [V8.7.2](https://github.com/RianFernandes69/orbita-088/commit/32f2d50)  | Melhorias no checkout, nas validações e no rodapé RF.dev.                                                                                |
| [V8.6.1](https://github.com/RianFernandes69/orbita-088/commit/ce77d01)  | Entrega, retirada e validação da cidade.                                                                                                 |
| [V8.5.1](https://github.com/RianFernandes69/orbita-088/commit/20c0044)  | Controle de horário de funcionamento e organização do código.                                                                            |
| [V8.4.1](https://github.com/RianFernandes69/orbita-088/commit/1b5b1e9)  | Melhorias no carrinho, agrupamento, observações e responsividade.                                                                        |

## Roadmap

- Melhorar a confiabilidade do checkout e ampliar a cobertura com testes automatizados.
- Validar com o proprietário a identificação do controlador, bases legais, prazos de retenção, canal definitivo e procedimento de atendimento a titulares.
- Conferir os cabeçalhos em um deploy de homologação e validar o fluxo comercial de recebimento de pedidos.
- Transferir validação de preços e pedidos para o back-end.
- Medir INP em dados de campo quando houver tráfego e validar o fluxo em leitores de tela e dispositivos reais.
- Configurar URL canônica, sitemap e imagem de compartilhamento após aprovação de indexação.

## Autoria

Desenvolvido individualmente por **Rian Fernandes** · **RF.dev** · [GitHub](https://github.com/RianFernandes69)

## Roadmap do site público

A próxima etapa é homologar os dados comerciais, horários, taxas e atendimento pelo WhatsApp com a hamburgueria. A validação de preços e pedidos no servidor permanece planejada.
