# Mission Control V9.8.8 · Refinamento visual

Base `54219e532b538f75f3dbcb41b5808655d2466353`. Branch `qa/v988-interface-final`. Os módulos aplicam a direção visual da [referência anterior](https://github.com/RianFernandes69/orbita-088/tree/qa/v988-interface-quality/prototypes/v988-ui) ao HTML e aos fluxos existentes do Mission Control.

| Módulo     | Entrega                                                                                                                                                                                                                                                                        | Capturas                                                                                                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pedido     | Código ORB em destaque, status semântico, contexto em campos, itens e adicionais, financeiro e timeline. A área de gerenciamento reúne transições, convites e ações de teste. Confirmação dedicada para classificar, arquivar e cancelar.                                      | [Desktop](qa-v988-final-capturas/pedido-desktop.png) · [Mobile](qa-v988-final-capturas/pedido-mobile.png) · [Confirmação desktop](qa-v988-final-capturas/confirmacao-desktop.png) · [Confirmação mobile](qa-v988-final-capturas/confirmacao-mobile.png) |
| Relatórios | KPIs compactos, filtros de período, área de faturamento com trechos retos, colunas de pedidos e horários, status com percentuais e contagens, pagamento segmentado, rankings, atendimento, comparação e CSV. O valor do ponto pode ser consultado por mouse, teclado ou toque. | [Desktop](qa-v988-final-capturas/relatorios-desktop.png) · [Mobile](qa-v988-final-capturas/relatorios-mobile.png)                                                                                                                                       |
| Avaliações | Nota média destacada, distribuição, satisfação, histórico e vazios distintos para consulta inicial e filtros. Moderação e resposta oficial seguem no cartão.                                                                                                                   | [Desktop](qa-v988-final-capturas/avaliacoes-desktop.png) · [Mobile](qa-v988-final-capturas/avaliacoes-mobile.png)                                                                                                                                       |
| Auditoria  | Filtros com o seletor compartilhado, timeline por dia no fuso de Fortaleza, resultados, labels de responsável e recurso e referências expansíveis. Falhas exibem a mensagem da API e permitem repetir a consulta da mesma página.                                              | [Desktop](qa-v988-final-capturas/auditoria-desktop.png) · [Mobile](qa-v988-final-capturas/auditoria-mobile.png)                                                                                                                                         |
| Categorias | Acordeões com ícones, total de itens, disponibilidade e prévia de até oito produtos. A ação Ver produtos abre a lista completa filtrada. Expansão e recolhimento animados nos navegadores que suportam `::details-content`.                                                    | [Desktop](qa-v988-final-capturas/categorias-desktop.png) · [Mobile](qa-v988-final-capturas/categorias-mobile.png)                                                                                                                                       |

## Contratos e dependências

- **Pedidos:** operações continuam nas rotas existentes de status, classificação e arquivamento. Mantêm revisão, motivo, permissões e auditoria do servidor. O arquivamento só aparece para pedidos já classificados como teste. O conflito `409` recarrega o registro e preserva a mensagem da API.
- **Relatórios:** depende do payload atual de `/admin/orders/metrics`, inclusive `daily`, `previous`, dimensões e rankings. Faturamento segue a data de conclusão e volume a data de registro. Um único dia desenha um ponto isolado. Ausência de conclusões gera vazio de faturamento, independentemente da existência de pedidos registrados. A comparação usa os valores retornados pelo servidor e o CSV preserva a proteção contra fórmulas.
- **Catálogo:** `product_count` vem da categoria. Ao expandir, o total disponível usa `matched` da consulta `category_id + availability=available`. A disponibilidade dos itens usa `effective_active`. O resumo da aba Produtos identifica as contagens restritas à lista renderizada.
- **Componentes compartilhados:** variáveis de cor, tipo, raio e tema existentes. Seletores reutilizam `select.css`, diálogos passam por `modal.js`, valores financeiros por `money-field.js`. Os estilos do filtro de período só são aplicados na rota Relatórios. Sidebar, topbar e Visão geral preservam seu código e estilo.

## Reprodução

Execute a prévia local com dados fictícios e estado de demonstração em memória por sessão. Abra `http://127.0.0.1:8766/mission-control/dashboard#relatorios` e selecione **Últimos 7 dias** para a série completa.

```sh
node tools/qa-v988-interface-final/preview.mjs
```

Encerre o servidor manual antes de iniciar a suíte, que usa a mesma porta.

```sh
npm ci
npx playwright install chromium
npx playwright test --config tools/qa-v988-interface-final/playwright.config.mjs
```

Defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE` para usar um Chromium instalado ou `QA_V988_CAPTURE=1` para regenerar as capturas. Elas usam viewport de 1440 × 900 e 390 × 844.

## Validação

**Resultados locais:** 18 cenários Chromium aprovados (44,7 s), com zero violações axe nos escopos verificados. Os dois cenários estendidos de relatórios e auditoria passaram novamente, cobrindo erro e retry, pedidos sem vendas e ida e volta entre páginas. Também passaram os 13 testes unitários, `npm run syntax` e `npm run lint`.

Matriz de 320, 375, 390, 430, 768, 1024, 1440 e 1920 px em ambos os temas, com verificação de limites dos componentes e erros de CSP/JavaScript. A suíte também cobre teclado, toque emulado, foco em modais, movimento reduzido, axe, CSV e respostas de conflito, erro e recuperação. Os testes de navegador usam APIs simuladas e exercitam os módulos do painel com CSP. A execução com PostgreSQL e contas reais, Safari, Firefox e aparelhos físicos está fora desta rodada. Os workflows atuais não disparam em pushes `qa/**`.

## Arquivos

- `backend/app/web/dashboard.html`, `css/modules-v988.css` e módulos `dashboard-{orders,reports,reviews,team,catalog}.js` e `module-states.js` em `backend/app/web/js/`.
- `backend/tests/browser/orders.spec.js` atualizado para as confirmações nativas.
- `tools/qa-v988-interface-final/` com servidor de demonstração, fixtures e suíte Playwright.
- Este relatório e as evidências em `docs/qa-v988-final-capturas/`.
