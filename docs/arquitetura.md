# Arquitetura da Órbita 088

## Referência e riscos

A referência da V8.12 é a V8.11.5, commit `b2f20ce`. O arquivo `js/script.js` concentrava a inicialização, o estado, a persistência, a validação, a renderização e os eventos em 2.859 linhas. O catálogo tinha 540 linhas e a folha de estilos, 3.786. O HTML principal tinha 1.021 linhas. A aplicação era estática e já usava IndexedDB, localStorage e importação de recursos versionados por URL.

Os pontos de maior risco foram a ordem da cascata, o foco da gaveta, os caminhos de imagens, a sincronização entre abas, o armazenamento legado e a abertura do WhatsApp. A refatoração manteve a ordem dos seletores, as mesmas imagens, a mesma transação entre abas e a mesma chave persistida. Antes das mudanças, foram capturados quadros da versão de referência e executada a regressão de carrinho nas sete larguras.

## Comparativo estrutural

| Arquivo ou conjunto             |                   V8.11.5 |                     V8.12 |
| ------------------------------- | ------------------------: | ------------------------: |
| Ponto de entrada `js/script.js` |              2.859 linhas |                 88 linhas |
| Catálogo `js/produtos.js`       |                540 linhas |                538 linhas |
| JavaScript de aplicação         | 2 arquivos / 3.399 linhas | 19 módulos / 3.592 linhas |
| Estilos servidos                |  1 arquivo / 3.786 linhas | 3 arquivos / 3.784 linhas |
| `index.html`                    |              1.021 linhas |              1.023 linhas |

O grafo de importações da V8.12 foi verificado sem ciclos. A contagem do JavaScript total inclui os imports e conectores explícitos introduzidos pela divisão.

## Responsabilidades

| Local                                                | Responsabilidade                                                                                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `js/script.js`                                       | Ponto de entrada. Cria o estado e conecta controladores por funções de retorno, mantendo a ordem de inicialização.                                                    |
| `js/config.js`                                       | Versão, limites, horários, fuso, formas de pagamento, cidade, taxas, validações, destino WhatsApp, chaves do navegador e breakpoints usados no JavaScript.            |
| `js/produtos.js` e `js/catalogo.js`                  | Catálogo, variantes, imagens e seleção de adicionais. O domínio oferece consulta independente da interface.                                                           |
| `js/carrinho.js`                                     | Estado da sessão, agrupamento, quantidades, preço unitário e subtotal em centavos.                                                                                    |
| `js/monetario.js`, `js/regras.js` e `js/pedido.js`   | Formatação, edição da máscara, validação, taxas, horário, troco, composição da mensagem e URL codificada.                                                             |
| `js/dados/`                                          | Normalização dos registros, migração de unidades antigas, projeção dos campos persistidos e transações IndexedDB/localStorage com revisão.                            |
| `js/interface/`                                      | Catálogo renderizado, gaveta e foco, interações do carrinho e do checkout, máscara no campo, mensagens e efeitos visuais.                                             |
| `js/util.js` e `js/diagnostico.js`                   | Escape HTML, normalização de texto e diagnósticos deduplicados com códigos fixos.                                                                                     |
| `css/base.css`, `css/checkout.css` e `css/style.css` | Base, catálogo, carrinho e checkout, seguidos dos estilos institucionais, breakpoints e ajustes finais. Os três arquivos são ligados em ordem e baixados em paralelo. |

O domínio e a validação de registros aceitam dados explícitos e podem ser testados no Node.js. Nenhum módulo de domínio importa a interface. A composição das notificações entre persistência, checkout e gaveta fica no ponto de entrada.

O catálogo deixou de expor a lista expandida `PRODUTOS`, que não tinha consumidores. O cálculo do troco e a validação de campos passaram a usar funções reutilizadas pelo checkout. A montagem da mensagem lê um estado explícito de checkout e usa as mesmas regras de validação, sem consultar o DOM.

## Contratos atuais e integração futura

Um carrinho salvo contém `{ itens, proximoId, revisao }`. Cada entrada é um par `[id, item]`, com `produtoId`, `quantidade`, `opcaoId`, `grupo`, `adicionais` e `observacao`. A hidratação resolve os IDs contra o catálogo, recupera escolhas válidas e expande unidades de registros legados. O IndexedDB mantém a revisão transacional. O espelho no localStorage transmite atualizações a outras abas pelo evento `storage`. Nome, endereço e pagamento continuam fora do registro persistido.

O formulário produz um retrato transitório com modalidade, nome, endereço de entrega quando necessário e forma de pagamento. A função de mensagem produz texto para revisão e cópia. O WhatsApp continua sendo um canal de atendimento durante a homologação.

Em uma futura integração FastAPI/PostgreSQL, o servidor deverá validar preços, variantes, adicionais, disponibilidade, horários, taxa, total e limites a partir de IDs enviados pelo cliente. A criação de pedidos deverá tratar idempotência, mudanças concorrentes de disponibilidade e estado do atendimento. O painel V9.0 poderá administrar catálogo, preços, disponibilidade, horários, regiões de entrega e dados de atendimento. Autenticação, permissões e auditoria de alterações administrativas também serão responsabilidade do servidor.

Os valores hoje repetidos no HTML como rótulos estáticos informativos continuam visíveis antes da execução dos scripts. Uma futura integração deverá prover esses rótulos com a mesma fonte de regras do servidor. A versão do release permanece explícita nas URLs HTML para invalidação de cache estático.

## Dependências de desenvolvimento

A aplicação mantém HTML, CSS e JavaScript nativos. A instalação npm traz dependências de desenvolvimento. Playwright executa os testes de navegador. Axe-core inspeciona acessibilidade. Pixelmatch e PNGJS comparam os quadros e produzem diffs. ESLint usa definições de globais de navegador e Node do pacote Globals. Prettier verifica o formato. O Node executa os testes unitários e o servidor estático local.

## Testes e limites

A suíte visual extrai o commit da referência para uma pasta temporária, serve ambos os builds com a mesma política local e compara os pixels no mesmo navegador. Arquivos de diagnóstico são produzidos apenas quando há divergências e ficam nos diretórios ignorados. A execução usa Chromium, movimento reduzido, fontes locais e relógio controlado. Em desenvolvimento, pode ser usado o binário do Chromium do sistema com `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

Os testes de navegador interceptam o WhatsApp. O axe-core usa um contexto separado para carregar a ferramenta sem afrouxar a CSP nos testes de checkout. A suíte automatizada cobre os estados enumerados nos arquivos de teste e deixa pendentes leitores de tela e dispositivos físicos. A validação comercial, a revisão jurídica, o teste dos cabeçalhos na hospedagem e a validação definitiva de pedidos no servidor continuam pendentes.

A verificação final local executou 40 testes. Foram 13 unitários, 7 de integração, 18 E2E e 2 casos visuais com 10 quadros cada. O resultado final foi 40 aprovados, sem casos reprovados ou ignorados. Não houve diferenças acima da tolerância de cor de 0,1 nos 20 quadros comparados. Durante o desenvolvimento, uma execução concorrente competiu pela pasta de artefatos e uma captura incluiu um aviso temporário em apenas uma versão. As saídas de teste foram separadas e a suíte visual passou a esperar o aviso desaparecer em ambas as versões. Cobertura de código não foi medida.

## Navegação e órbita

O scroll spy usava uma linha de referência fixa perto do cabeçalho. Sobre podia aparecer na área visível sem cruzar essa linha antes da regra de fim da página. O ponto de referência agora é o centro da área útil abaixo do cabeçalho. Contato assume ao fim da rolagem manual. O recalculo por quadro também atende redimensionamentos.

O clique em um link do menu mantém a seção escolhida ativa durante a rolagem da âncora nativa. Sobre e Contato podem alcançar a mesma posição máxima, então a regra do rodapé se aplica à rolagem manual. Uma nova rolagem do usuário ou a mudança de âncora fora do menu devolve a seleção ao scroll spy.

`js/interface/orbita.js` calcula a distância ao longo das curvas frontais e traseiras do anel em SVG. A camada traseira usa uma máscara vetorial da silhueta do hambúrguer. O rastro, o halo, a onda, o reflexo e as partículas acompanham a mesma trajetória. As configurações de velocidade (1,3×) e intensidade ficam na constante `ORBITA`. O efeito reutiliza os elementos SVG e pausa fora da área visível, em abas ocultas e com movimento reduzido.

A validação da integração na base da main passou com 13 testes unitários e 31 testes Playwright. A verificação adicional em Chromium cobriu navegação por rolagem e clique em 1440 × 900, 768 × 1024 e 390 × 844, um ciclo orbital, movimento reduzido e ausência de erros no console.

## Ícones das categorias

A barra usa símbolos SVG locais de 24 × 24 em `index.html`, renderizados a 17 px pelo componente de ícones existente. O traço passa por `currentColor` para acompanhar as cores e a transição do botão. Os símbolos são decorativos, e o nome da categoria continua sendo o rótulo acessível do filtro.

## Mascote Orbi

A seção Sobre usa os elementos vetoriais do SVG original no próprio HTML, com identificadores exclusivos. O reflexo dourado é definido em `images/mascote-orbi.svg`, compartilhado entre o carrinho vazio, o rodapé, as notificações e os favicons da página principal e de Privacidade. O SVG animado da seção Sobre reutiliza exclusivamente esse traço pelo identificador `orbi-reflexo-capacete`. A esfera, o reflexo e o rastro alternam entre grupos posicionados na frente e atrás do desenho, com a mesma elipse de raios 172 e 46 e inclinação de −14°. Na metade traseira, os elementos opacos do próprio mascote fazem a ocultação.

O módulo `js/interface/orbi.js` usa velocidade de 1,3× sobre um período-base de 7,8 s, completando uma volta em 6 s, com intensidade orbital de 0,82. Um único `requestAnimationFrame` movimenta os elementos reutilizados. A interseção da seção, a visibilidade da aba e a preferência de movimento reduzido controlam o quadro e as animações CSS. A levitação e a sombra compartilham um ciclo de 6,8 s. Ondas da antena, olhos, estrelas, halo e reflexo do subtítulo têm ritmos próprios.

Em movimento reduzido, o mascote e o traço ficam estáticos. Os olhos piscam mantendo os vetores originais; o cursor provoca uma reação discreta no mascote inteiro. No toque, a reação retorna ao repouso sem capturar gestos de navegação.

Os testes de regressão cobrem o layout estático em 320, 390, 768, 1024, 1440 e 1920 px, a validade geométrica da trajetória, a alternância das camadas, a posição da antena, o rastro e a pausa fora da tela. Os testes de interação cobrem cursor e toque.

Na validação local, passaram 13 testes unitários e 40 testes de navegador do site, além de 29 testes do backend com PostgreSQL e 7 testes de navegador do painel na branch administrativa. Os testes do painel foram executados com contas descartáveis.
