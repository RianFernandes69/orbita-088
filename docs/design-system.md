# Design System · Formulários do Mission Control

O painel compartilha tokens de superfície, borda, texto, dourado e foco. Os estilos de formulário são carregados em `dashboard.html` e ficam restritos a `.dashboard`. O login e o Orb Energy System têm estilos e scripts próprios.

## Componentes

| Componente                             | Uso                                                                                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Texto, busca, senha, e-mail e textarea | Use os elementos HTML com rótulos associados. Os estilos compartilhados aplicam superfície, borda, foco, hover e invalidez.                                                                                   |
| Inteiro                                | Use `data-integer`, `data-min`, `data-max`, `inputmode="numeric"` e um rótulo com `data-integer-label` dentro de `.integer-field`. Chame `bindInteger` ao criar o campo e `setInteger` ao carregar seu valor. |
| Dinheiro                               | Use `bindMoney`, `setMoney` e `readMoney` do módulo monetário. O campo exibe BRL e o contrato usa centavos inteiros.                                                                                          |
| Ativação                               | Use um checkbox HTML com `role="switch"` e rótulo `.form-choice`. Espaço alterna o estado. O formulário lê `checked`.                                                                                         |
| Seleção múltipla ou exclusiva          | Use checkboxes para múltipla seleção e radios com o mesmo `name` para opção exclusiva. Ambos têm estilos reutilizáveis em `form-controls.css`.                                                                |
| Seletores                              | Envolva o `select` em `.select-field`. O navegador fornece foco, teclado e semântica.                                                                                                                         |
| Datas e horários                       | Use campos nativos e o esquema de cores do tema. O calendário e os diálogos do sistema dependem do navegador.                                                                                                 |
| Botões, paginação e menus              | Use `.button` e preserve os estados de desabilitado. Menus de ações com `details` mantêm abertura nativa e fechamento com Escape.                                                                             |

Os campos inteiros substituem o controle nativo por botões de menos e mais com ícones lineares e área de toque de 44 px. O foco principal permanece no campo. As setas do teclado alteram o valor em um passo. A edição direta aceita dígitos e valida os limites antes do envio. Os limites atuais são 0–99.999 para ordem, 0–60 para mínimo e 1–60 para máximo. Alterações futuras devem manter os limites da interface sincronizados com os schemas e as regras do back-end.

Os switches mantêm a semântica binária, a indicação visual de foco e as cores do tema. O CSS base reduz transições quando o usuário ativa movimento reduzido. Em modo de alto contraste, controles binários voltam à representação do navegador.

## Escopo da revisão V9.3.1

A auditoria percorreu Visão geral, Pedidos, Produtos, Relatórios, Equipe, Avaliações e Configurações. Foram inspecionados filtros de período e catálogo, formulários de equipe e catálogo, conta, senha, botões, paginação, rolagem, foco, validação e menu de ações. Na V9.3.1, Pedidos, Relatórios e Avaliações exibiam estados de integração. O painel atual usa switches para ativação e oferece estilos reutilizáveis para checkboxes e radios. Nessa revisão, ainda não havia formulário de upload.

As listas de seleção usam `appearance: base-select` onde há suporte. Nos demais navegadores, o campo fechado usa o estilo do painel e a lista segue a apresentação nativa com o esquema de cores do tema.

## Validação da V9.3.1

Passaram 29 testes Python com PostgreSQL, 7 testes Playwright do painel e 40 testes do cardápio público. O cenário do catálogo cobre os limites dos controles inteiros, edição por teclado, os botões de incremento e decremento, a persistência da ordem e a disponibilidade pela API. O formulário aberto foi conferido nos dois temas, sem rolagem horizontal a 320 px e sem violações detectadas pelo axe-core na revisão. O esquema passou em `alembic check`. Esta etapa mantém as migrations existentes.

A V9.4 reutiliza seletores, switches, campos BRL e controles inteiros nas cinco abas do catálogo. Para navegar pelas abas, use as setas ou Home e End. A biblioteca e o editor usam os diálogos modais existentes e retornam o foco ao controle de origem.

O módulo Pedidos da V9.5 reutiliza os modais, seletores, máscara BRL, controles inteiros, paginação e realimentação do painel. A cotação aparece no formulário e precisa estar atualizada antes de registrar o pedido.

Na V9.5.1, o X permanece no cabeçalho dos modais durante a rolagem. X, botões de fechar e Esc solicitam confirmação quando há alterações pendentes. Gravações concluídas dispensam confirmação.

Na V9.8.8, a barra lateral recolhida mostra rótulos em tooltips. O drawer móvel usa foco modal. Relatórios oferecem leitura por teclado no seletor de datas dos gráficos, valores disponíveis nas barras e comparação tabular. As animações de navegação, painéis e acordeões respeitam a preferência de movimento reduzido.

## Estrutura compartilhada da V9.8.8

- `dashboard.css` concentra os tokens de superfície, texto, borda e foco dos dois temas em `.dashboard`. Os componentes dos módulos herdam esses tokens.
- `dashboard.html` e `dashboard.js` usam `#toggle-nav` na sidebar desktop e `#open-nav` na topbar mobile. Ambos declaram o painel controlado via `aria-controls`. O drawer mantém o foco modal.
- `setupOverview({ onExpired, isOwner })` em `dashboard-overview.js` retorna a função de carregar indicadores e controla a barra de período compartilhada. O contrato `GET /api/v1/admin/orders/metrics` permanece o mesmo. Na Visão geral, os registros diários são reunidos em até sete faixas no período escolhido.
- `dashboard-orders.js` exporta os rótulos `STATUS`, `PAYMENT` e `FULFILLMENT`. `setupOrders` fica responsável pelo carregamento de Pedidos. O contêiner `#report-charts` usa `renderReports` para indicadores e gráficos especializados, com carregamento e recuperação gerenciados por `setupOverview`. Os módulos usam `modules-v988.css` e os tokens da estrutura compartilhada.

A folha `polish-v988.css` reúne o refinamento final sobre os tokens compartilhados. O ranking da Visão geral mostra até três itens por unidades e transfere o foco ao ranking completo em Relatórios. O novo pedido mantém total e ações visíveis no rodapé do diálogo. O histórico prioriza código ORB, cliente, modalidade, status e preço.

No release candidate, os painéis pendentes da Visão geral e Equipe reutilizam a animação discreta de carregamento. A variante de um dia preserva leitura, eixos e destaque com altura compacta. O editor distingue os dados do cliente com a superfície elevada da paleta.

Na integração V9.8.9, a interface parte do refinamento aprovado. Uma comparação com a versão publicada serve de referência ao aceite visual, que depende da entrega especializada de layout.

O painel aplica o tema em `body.dashboard[data-theme]`. Texto e superfície dos cabeçalhos do catálogo usam os tokens desse tema. O teste com API real alterna claro e escuro com categorias abertas.
