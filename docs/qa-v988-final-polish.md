# Mission Control V9.8.8 · Última inspeção visual

Base integrada `330086f`. Branch de trabalho `qa/v988-final-polish`.

- **Visão geral:** ranking compacto dos três primeiros por unidades com receita, quando disponível. O link navega até o ranking completo em Relatórios. Movimento de um único dia vira uma leitura pontual com data e quantidade. Pedidos recentes e status usam ícones e rótulos consistentes. Os quatro indicadores e os filtros existentes foram preservados.
- **Pedidos e catálogo:** a lista prioriza ORB, cliente, status, modalidade e preço. O editor usa duas colunas no desktop e mantém total e ações no rodapé do modal. Os controles de quantidade e orçamento continuam com as validações da V9.8.8. Produtos exibem miniaturas ou ícone de produto, preços e disponibilidade; categorias e demais áreas usam chevrons coerentes.
- **Relatórios, equipe e avaliações:** ajustes de altura, escalas e leitura dos gráficos. O primeiro ponto selecionado em horários destaca o pico real. Contas exibem iniciais, função e estado. Avaliações vazias mantêm a estrutura dos indicadores, com travessão para a nota e satisfação sem observações.
- **Configurações e acabamento:** horários têm grupo próprio. Notificações, barras de rolagem e microinterações usam as cores existentes. Animações dos módulos respeitam movimento reduzido. Sidebar, topbar, APIs, migrations e controles de segurança continuam com o código integrado.

## Evidência e reprodução

**Resultados:** 15 cenários Chromium distintos aprovados em rodadas separadas, 68 testes Python e 13 testes unitários JavaScript aprovados. `alembic check`, sintaxe, lint e formatação concluídos. Os workflows de CI existentes não disparam em pushes `qa/**`; as configurações Vercel herdadas desabilitam deployments Git desse padrão.

As [16 capturas](qa-v988-polish-capturas/) mostram oito superfícies em 1440 × 900 no tema escuro e 390 × 844 no tema claro. A prévia Cloud usa a aplicação real com uma base PostgreSQL 17 descartável e registros de demonstração cadastrados pelas rotas administrativas. Os registros de demonstração existem apenas nessa base. As credenciais da prévia são temporárias e não integram a branch.

A suíte afetada cobre navegação, catálogo, publicação, merchandising, equipe, auditoria, configuração, novo pedido, orçamento, avaliações, ações de teste, CSV e períodos vazios. O cenário adicional verifica ranking com valores do banco, foco no destino, editor, estados vazios, axe e adaptação desktop/mobile. A inspeção adicional verificou 28 combinações de tela, largura e tema, inclusive histórico em 320 px, sem rolagem horizontal mensurada.

Execute em instância descartável, com `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true` para o teste de convite de avaliação. Aplique as migrations antes dos testes e configure as contas locais conforme o [guia do backend](../backend/README.md#testes-de-navegador).

```sh
npx playwright test --config mission-control.playwright.config.js \
  dashboard.spec.js catalog-publication.spec.js merchandising.spec.js modal.spec.js
npx playwright test --config mission-control.playwright.config.js orders.spec.js
npx playwright test --config mission-control.playwright.config.js polish.spec.js
```

Use uma base nova para `polish.spec.js`, que cadastra os registros da evidência. Com `MC_POLISH_CAPTURE=1`, o cenário grava as capturas principais. Em execuções consecutivas pela mesma origem, separe as suítes por janela de login para respeitar o limite de 12 tentativas por minuto por IP. O limite permaneceu habilitado.

Após a integração, o workflow **Mission Control** executa `polish.spec.js` no runner Linux, em banco recriado com Alembic e sessão OWNER descartável. As contagens anteriores neste documento registram a rodada da branch de origem.
