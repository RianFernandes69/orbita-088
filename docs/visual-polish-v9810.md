# Mission Control V9.8.10 · Comparações visuais

O Chromium capturou a interface em `4cfd7b6` e a branch de refinamento com o mesmo relógio, viewport e dados fictícios. As imagens de tela inteira incluem a faixa da demonstração local. A altura da viewport foi de 900 px.

| Módulo      | Cenário                      | Antes                                                       | Depois                                                        |
| ----------- | ---------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| Relatórios  | 390 px · escuro · com dados  | [Antes](visual-v9810/antes-390-dark-com-relatorios.webp)    | [Depois](visual-v9810/depois-390-dark-com-relatorios.webp)    |
| Relatórios  | 1366 px · escuro · com dados | [Antes](visual-v9810/antes-1366-dark-com-relatorios.webp)   | [Depois](visual-v9810/depois-1366-dark-com-relatorios.webp)   |
| Relatórios  | 1920 px · claro · sem dados  | [Antes](visual-v9810/antes-1920-light-sem-relatorios.webp)  | [Depois](visual-v9810/depois-1920-light-sem-relatorios.webp)  |
| Visão geral | 390 px · escuro · com dados  | [Antes](visual-v9810/antes-390-dark-com-visao-geral.webp)   | [Depois](visual-v9810/depois-390-dark-com-visao-geral.webp)   |
| Visão geral | 1366 px · escuro · com dados | [Antes](visual-v9810/antes-1366-dark-com-visao-geral.webp)  | [Depois](visual-v9810/depois-1366-dark-com-visao-geral.webp)  |
| Visão geral | 1920 px · claro · sem dados  | [Antes](visual-v9810/antes-1920-light-sem-visao-geral.webp) | [Depois](visual-v9810/depois-1920-light-sem-visao-geral.webp) |

Relatórios aproveita a largura útil do conteúdo. Em 1366 px, a captura com dados caiu de 2168 para 1917 px de altura. O período vazio em 1920 px caiu de 1587 para 1043 px, com indicadores, comparação e CSV ainda disponíveis.

A revisão cobriu Visão geral, Pedidos, Produtos, Relatórios, Equipe, Avaliações e Configurações em 320, 390, 768, 1366, 1920 e 2560 px nos dois temas. A suíte de interface confere geometria e overflow, contraste com axe, controles por teclado, confirmação, erros e estados vazios.

```powershell
npx playwright test --config tools/qa-v988-interface-final/playwright.config.mjs
```
