# Arquitetura da Órbita 088

O repositório reúne o [cardápio V8.12.2 em desenvolvimento](../README.md) e a [Mission Control V9.8.1](../backend/README.md). O cardápio funciona no navegador. A API administrativa oferece autenticação, auditoria, equipe, catálogo e pedidos manuais independentes do site público.

## Site público

O ponto de entrada `js/script.js` inicializa o estado e conecta os controladores. Os módulos de domínio recebem dados explícitos e podem ser testados em Node.js sem DOM.

- **Catálogo e estado.** `js/produtos.js` define produtos e opções, `js/catalogo.js` resolve categorias, variantes e adicionais, e `js/carrinho.js` aplica alterações ao carrinho.
- **Pedido e validação.** `js/regras.js` concentra horário, atendimento e validação, `js/monetario.js` trata valores e máscara, e `js/pedido.js` prepara a mensagem do pedido a partir de um estado explícito.
- **Persistência.** `js/dados/` normaliza registros, recupera carrinhos legados e concentra as transações e revisões. O carrinho usa IndexedDB, e o espelho no localStorage sinaliza atualizações entre abas.
- **Interface.** `js/interface/` renderiza o catálogo e controla gaveta, foco, checkout, máscara e mensagens. `js/util.js` e `js/diagnostico.js` concentram utilitários e códigos de diagnóstico.
- **Estilos.** `css/base.css`, `css/checkout.css` e `css/style.css` separam base, fluxo de pedidos e seções institucionais. O HTML carrega os arquivos em ordem de cascata e usa URLs versionadas para invalidar o cache estático.

O registro do carrinho contém `{ itens, proximoId, revisao }`. Cada entrada associa um ID a produto, quantidade, variante, grupo, adicionais e observação. A hidratação resolve e valida os identificadores no catálogo. Nome, endereço e pagamento ficam no estado transitório do checkout. O pedido preparado pode ser copiado, e a confirmação ocorre na conversa com a hamburgueria.

## Navegação e órbita do site público

O scroll spy em `js/interface/navegacao.js` usava uma linha fixa 40 px abaixo do cabeçalho. Uma seção curta próxima do rodapé podia ocupar a tela sem cruzar essa linha antes da regra de fim de página. Agora a referência é o centro da área útil abaixo do cabeçalho. Scroll e redimensionamento compartilham o mesmo processamento por quadro. No fim da rolagem manual, Contato tem precedência.

O clique em um link do menu mantém a seção escolhida ativa durante a rolagem da âncora nativa. Sobre e Contato podem alcançar a mesma posição máxima, então a regra do rodapé se aplica à rolagem manual. Uma nova rolagem do usuário ou a mudança de âncora fora do menu devolve a seleção ao scroll spy.

Na V8.12.1, duas curvas aproximavam a linha gravada no WebP. A camada SVG centralizava o recorte no desktop, enquanto a imagem usava `object-position: 60% 40%` com `cover`. No mobile, a passagem para `contain` e as proporções arredondadas das variantes do WebP também exigem registro explícito.

O SVG usa um caminho fechado calibrado sobre a faixa contínua da foto de 900 × 472. A arte contém um risco luminoso paralelo perto da alface. O caminho segue a linha que contorna o lado direito e retorna pelo fundo. O módulo reproduz no `viewBox` o retângulo pintado pela imagem, respeitando a variante carregada, `object-fit` e `object-position`. A imagem e o SVG recebem o mesmo parallax, o mesmo recorte e a mesma máscara de borda.

O núcleo, o halo e os pontos do rastro recebem coordenadas pelo comprimento do mesmo caminho. O reflexo usa um trecho do próprio path via `stroke-dasharray`. Um único grupo fica visível fora da silhueta e na abertura que acompanha a faixa dianteira. A alface e o pão recortam a luz na entrada e na saída, enquanto o progresso continua durante toda a passagem traseira.

O relógio avança pelo intervalo real entre quadros. O ciclo dura cerca de 8,46 s a 1,3×. A fase é preservada quando a aba fica oculta, a Hero sai da tela ou um intervalo de pelo menos 1 s indica suspensão. A preferência por movimento reduzido oculta e pausa a animação.

Os [testes da órbita](../tests/e2e/orbita.spec.js) comparam pontos do WebP com a curva, verificam o registro responsivo entre 320 e 1920 px e medem o centro da esfera, a continuidade, a oclusão e a retomada. Execute `npm run test:e2e -- tests/e2e/orbita.spec.js tests/e2e/hero.spec.js`. Em Chromium, 15 pontos amostrados da foto ficaram a até 0,99 px CSS do caminho nas larguras verificadas. A geometria do núcleo e do reflexo foi validada com tolerância de 0,05 px CSS. Chromium e WebKit foram verificados em desktop e emulação mobile. O aceite visual no iPhone físico depende de homologação.

## Mission Control e integração futura

A API FastAPI valida a configuração via Pydantic Settings, gerencia sessões do SQLAlchemy com PostgreSQL 17 e versiona o esquema com Alembic. O PostgreSQL armazena o catálogo administrativo, com categorias relacionais, preços em centavos e grupos de opções documentados no [contrato do catálogo](catalogo.md). Os pedidos comerciais continuam no cardápio. A prontidão consulta o banco e a liveness verifica somente o processo. Saiba como [configurar, testar e diagnosticar a API](../backend/README.md).

Os pedidos manuais já validam catálogo, preços, opções, disponibilidade, permissões e status no servidor. A criação grava snapshots e usa idempotência. O futuro checkout público ainda precisa integrar essas regras e validar horário, região e taxa de entrega. [Pedidos administrativos](pedidos.md)

O módulo `backend/app/web/js/money-field.js` formata BRL e converte entradas ao inteiro em centavos. A integração chama `bindMoney`, `setMoney` e `readMoney`. Os limites do campo precisam corresponder ao contrato Pydantic e às constraints aplicáveis do banco.

A iconografia do painel fica em `backend/app/web/js/dashboard-ui.js`. Os SVGs decorativos usam nomes semânticos e os controles mantêm seus rótulos acessíveis. A marca orbital e as animações do login têm implementação própria.

Os controles reutilizáveis ficam em `backend/app/web/css/form-controls.css` e `backend/app/web/js/form-controls.js`. Os módulos declarativos mantêm rótulos, navegação por teclado e preenchimento de formulários. [Design System](design-system.md)

## Testes do site

A [V8.12](../CHANGELOG.md) dividiu o JavaScript e o CSS em módulos e separou testes unitários, integração, navegador e regressão visual. A comparação visual extrai a referência V8.11.5 do Git, commit [`b2f20ce`](https://github.com/RianFernandes69/orbita-088/commit/b2f20ce), serve os dois estados pelo mesmo servidor local e usa Pixelmatch e PNGJS. O Chromium usa fontes locais e relógio controlado. Defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE` para usar o binário instalado no sistema.

Os testes interceptam o WhatsApp. O axe-core é carregado em contexto separado, preservando a política de conteúdo nos testes de checkout. Testes com leitores de tela e dispositivos físicos, revisão jurídica, homologação de cabeçalhos na hospedagem e validação definitiva de pedidos no servidor seguem pendentes.

## Fronteira administrativa

O Mission Control mantém autenticação, permissões e auditoria em uma API independente. Contas e sessões ficam no PostgreSQL. O cardápio mantém o carrinho no navegador. [Arquitetura de autenticação](autenticacao.md)

## Ícones das categorias

A barra usa símbolos SVG locais de 24 × 24 em `index.html`, renderizados a 17 px pelo componente de ícones existente. O traço passa por `currentColor` para acompanhar as cores e a transição do botão. Os símbolos são decorativos, e o nome da categoria continua sendo o rótulo acessível do filtro.

## Mascote Orbi

A seção Sobre usa os elementos vetoriais do SVG original no próprio HTML, com identificadores exclusivos. O reflexo dourado é definido em `images/mascote-orbi.svg`, compartilhado entre o carrinho vazio, o rodapé, as notificações e os favicons da página principal e de Privacidade. O SVG animado da seção Sobre reutiliza exclusivamente esse traço pelo identificador `orbi-reflexo-capacete`. A esfera, o reflexo e o rastro alternam entre grupos posicionados na frente e atrás do desenho, com a mesma elipse de raios 172 e 46 e inclinação de −14°. Na metade traseira, os elementos opacos do próprio mascote fazem a ocultação.

O módulo `js/interface/orbi.js` usa velocidade de 1,3× sobre um período-base de 7,8 s, completando uma volta em 6 s, com intensidade orbital de 0,82. Um único `requestAnimationFrame` movimenta os elementos reutilizados. A interseção da seção, a visibilidade da aba e a preferência de movimento reduzido controlam o quadro e as animações CSS. A levitação e a sombra compartilham um ciclo de 6,8 s. Ondas da antena, olhos, estrelas, halo e reflexo do subtítulo têm ritmos próprios.

Em movimento reduzido, o mascote e o traço ficam estáticos. Os olhos piscam mantendo os vetores originais; o cursor provoca uma reação discreta no mascote inteiro. No toque, a reação retorna ao repouso sem capturar gestos de navegação.

Os testes de regressão cobrem o layout estático em 320, 390, 768, 1024, 1440 e 1920 px, a validade geométrica da trajetória, a alternância das camadas, a posição da antena, o rastro e a pausa fora da tela. Os testes de interação cobrem cursor e toque.

Na validação local, passaram 13 testes unitários e 40 testes de navegador do site, além de 29 testes do backend com PostgreSQL e 7 testes de navegador do painel na branch administrativa. Os testes do painel foram executados com contas descartáveis.

## Ofertas e biblioteca administrativa

Os endpoints de ofertas e imagens complementam o catálogo sob `/api/v1/admin/catalog`. A migração `0004_merchandising` preserva as tabelas existentes e acrescenta ofertas com revisões otimistas, vínculos referenciais e imagens WebP persistidas no PostgreSQL. A camada de armazenamento tem contrato próprio para futura adoção de um provedor de objetos. O catálogo público continua estático e não consulta essas rotas. [Operação, API e limites](catalogo.md#promoções-combos-e-imagens)
