# Órbita 088 · QA de interface V9.8.8

Base revisada: `5c015b74ae15c24b9171fb365caad1d07069b3f4`. Branch independente: `qa/v988-interface-quality`.

## Referência interativa

Sirva a raiz do checkout e abra `/prototypes/v988-ui/`. As telas usam dados de demonstração determinísticos, exibem o selo **Demonstração** e funcionam sem API. O tema segue o sistema e admite preferência local. A navegação usa fragmentos para permitir links diretos e histórico do navegador.

| Módulo     | Referência                                                                                                                                                                                     | Capturas                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Relatórios | Faturamento e pedidos diários, status, ranking, horários, pagamentos e atendimento. Filtros globais por período e modalidade, comparação opcional e valores pontuais por mouse, foco ou toque. | [Desktop](qa-v988-capturas/relatorios-desktop.png) · [Mobile](qa-v988-capturas/relatorios-mobile.png) |
| Avaliações | Nota média, total, satisfação, distribuição por estrelas, faixas de sentimento e histórico. Filtros por período, modalidade e nota.                                                            | [Desktop](qa-v988-capturas/avaliacoes-desktop.png) · [Mobile](qa-v988-capturas/avaliacoes-mobile.png) |
| Auditoria  | Timeline agrupada por dia, hora local, ação, responsável e recurso. Eventos e identificadores em detalhes expansíveis.                                                                         | [Desktop](qa-v988-capturas/auditoria-desktop.png) · [Mobile](qa-v988-capturas/auditoria-mobile.png)   |
| Categorias | Acordeões, ícones, total de itens e contagem de disponíveis, com status de cada produto.                                                                                                       | [Desktop](qa-v988-capturas/categorias-desktop.png) · [Mobile](qa-v988-capturas/categorias-mobile.png) |

Navegação em [tema claro com sidebar recolhida](qa-v988-capturas/relatorios-claro-sidebar-recolhida.png) e [drawer mobile](qa-v988-capturas/drawer-mobile.png). As capturas foram feitas em 1440 × 900 e 390 × 844, com página inteira nas oito telas e enquadramento da janela nas duas imagens de navegação.

Na demonstração de Relatórios, faturamento e ticket médio consideram pedidos concluídos. A visão de volume e status considera todos os pedidos. Pagamento e ranking consideram os concluídos. A comparação usa os sete dias imediatamente anteriores. Em Avaliações, satisfação é a parcela de notas 4 ou 5, com nota 3 neutra e notas 1 e 2 negativas. Para reproduzir os vazios, selecione **9 a 15 dez. 2026** em Relatórios ou **1 estrela** em Avaliações.

## Achados e recomendações para integração

| Prioridade | Observação na base estável                                                                                                                                                               | Recomendação                                                                                                                                                                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1         | Relatórios e Visão geral exibem o mesmo bloco. O carregamento consulta métricas agregadas e o painel “Resultados do período” exibe texto, sem séries ou comparação.                      | Montar painel próprio. Definir unidade, fuso, denominador e estados por indicador. Aplicar um único conjunto de filtros e aguardar os dados da mesma seleção antes de renderizar KPIs e séries. Expor pontos com nome, valor e período para teclado e toque.                                                              |
| P1         | O módulo Avaliações compacta média, distribuição e sentimento em linhas de texto. O histórico oferece moderação, mas o vazio é comunicado em uma frase na área de indicadores.           | Dar posição fixa a média, total e satisfação. Mostrar distribuição e contagens por faixa junto ao histórico. Permitir limpar filtros no vazio e preservar paginação, moderação e resposta oficial da base.                                                                                                                |
| P1         | A auditoria exibe `actor_id`, IDs do recurso e referência da requisição como campos centrais, com registros em lista simples.                                                            | Agrupar por dia no fuso da operação e mostrar ação, horário, resultado e rótulos autorizados de responsável/recurso. Manter IDs e referência da requisição sob expansão. Usar fallback legível para ator do sistema, removido ou sem acesso e preservar paginação.                                                        |
| P2         | A navegação sinaliza o link ativo com `aria-current` e oferece títulos nativos. Em modo compacto, os rótulos visíveis somem. No mobile, o breadcrumb perde o contexto “Mission Control”. | Reusar o drawer e a devolução de foco observados na base. Usar indicador lateral e ícones semânticos, tooltip acessível por foco e ponteiro, logo reconhecível recolhido e breadcrumb em landmark com página atual. Manter identificação de identidade e papel no perfil e alvo mínimo de 44 px nos controles principais. |
| P2         | A aba Categorias lista ações por categoria. A organização por grupos expansíveis fica na aba de produtos, sem um resumo compacto de contagem e disponibilidade na categoria.             | Levar contagem total e disponível ao resumo do acordeão. Associar ícone a tipo e usar texto de status. Preservar editar, ativar e acesso aos produtos.                                                                                                                                                                    |
| P2         | Foco inicial, Escape e retorno de foco passaram no drawer e no modal de categoria da base a 320 px.                                                                                      | Repetir nas telas integradas da V9.8.8. Conferir troca de breakpoint com drawer aberto, foco após limpar filtros, tipografia a 320 px e movimento reduzido.                                                                                                                                                               |

Fontes da inspeção: [navegação e roteamento](../backend/app/web/js/dashboard.js), [estrutura do painel](../backend/app/web/dashboard.html), [métricas atuais](../backend/app/web/js/dashboard-orders.js), [avaliações](../backend/app/web/js/dashboard-reviews.js), [auditoria](../backend/app/web/js/dashboard-team.js) e [categorias](../backend/app/web/js/dashboard-catalog.js).

## Reprodução

Para abrir o protótipo localmente, a partir da raiz:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Encerre o servidor manual antes da suíte, que inicia seu próprio servidor na mesma porta.

```sh
npm ci
npx playwright install chromium
npx playwright test --config prototypes/v988-ui/playwright.config.mjs
```

Para usar um Chromium já instalado, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE` com seu caminho. Para regenerar os PNGs, execute a mesma suíte com `QA_V988_CAPTURE=1`. Os traces de falhas e anexos JSON ficam em `test-results/v988-interface/`.

## Resultados

- **Chromium 156.0.8078.79 + Playwright 1.65.2:** 21 cenários aprovados em 35,2 s, incluindo a geração das dez capturas. Nenhuma rolagem horizontal ou projeção lateral dos componentes medidos. Axe retornou zero violações nas superfícies verificadas.
- **Animação da sidebar:** 10 intervalos de quadro na janela de amostragem de cerca de 260 ms, com maior intervalo de 50 ms. Vale medir no painel integrado com volume real e aparelho de entrada, sobretudo se o redimensionamento dos gráficos ocorrer durante a transição.
- **Validação local adicional:** 13 testes unitários aprovados. `npm run syntax` e `npm run lint` concluídos. Os workflows atuais não incluem pushes `qa/**`.

## Cobertura e limites

- **Matriz:** 320, 375, 390, 430, 768, 1024, 1440 e 1920 px, em claro e escuro. São 64 combinações de tela, largura e tema no protótipo e mais 64 na base. Testes comparam largura do documento e limites horizontais de componentes.
- **Interação:** teclado, salto para conteúdo, sidebar recolhida, drawer, mudança de breakpoint, foco inicial/devolvido, perfil, modal de filtros, tooltips, toque emulado, navegação por URL, filtros e vazios, detalhes e acordeões.
- **Acessibilidade visual:** axe por tela e tema, com diálogo de filtros no protótipo. A legibilidade foi conferida nas capturas. A cobertura automatizada de contraste depende dos elementos renderizados, e o canvas é inspecionado visualmente com seus valores expostos pelos controles.
- **Movimento:** desativação de animações e transições com `prefers-reduced-motion: reduce`. Sondagem local por `requestAnimationFrame` durante o recolhimento da sidebar, sujeita à carga da máquina. A amostragem é diagnóstica e não representa desempenho em aparelho físico.
- **Ambiente:** Chromium headless em Linux. Os testes da base servem HTML, CSS e JavaScript existentes e interceptam chamadas de API no navegador para expor estados vazios e uma sessão descartável. Safari, Firefox, aparelhos físicos, backend real e a implementação paralela da V9.8.8 estão fora da execução registrada.

## Arquivos da branch

- `prototypes/v988-ui/index.html`, `interface.css` e `interface.js` — referência interativa.
- `prototypes/v988-ui/playwright.config.mjs`, `tests/base-estavel.spec.mjs` e `tests/interface.spec.mjs` — configuração e testes exclusivos.
- `docs/qa-v988-capturas/*.png` — evidências visuais.
- `docs/qa-v988-interface.md` — resultados, achados e recomendações.
