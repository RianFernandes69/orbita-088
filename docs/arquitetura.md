# Arquitetura da Órbita 088

O repositório reúne o [cardápio público V8.12](../README.md) e a [Mission Control V9.3.1](../backend/README.md). O cardápio funciona no navegador. A API administrativa oferece autenticação, auditoria, equipe e catálogo independente do site público.

## Site público

O ponto de entrada `js/script.js` inicializa o estado e conecta os controladores. Os módulos de domínio recebem dados explícitos e podem ser testados em Node.js sem DOM.

- **Catálogo e estado.** `js/produtos.js` define produtos e opções, `js/catalogo.js` resolve categorias, variantes e adicionais, e `js/carrinho.js` aplica alterações ao carrinho.
- **Pedido e validação.** `js/regras.js` concentra horário, atendimento e validação, `js/monetario.js` trata valores e máscara, e `js/pedido.js` prepara a mensagem do pedido a partir de um estado explícito.
- **Persistência.** `js/dados/` normaliza registros, recupera carrinhos legados e concentra as transações e revisões. O carrinho usa IndexedDB, e o espelho no localStorage sinaliza atualizações entre abas.
- **Interface.** `js/interface/` renderiza o catálogo e controla gaveta, foco, checkout, máscara e mensagens. `js/util.js` e `js/diagnostico.js` concentram utilitários e códigos de diagnóstico.
- **Estilos.** `css/base.css`, `css/checkout.css` e `css/style.css` separam base, fluxo de pedidos e seções institucionais. O HTML carrega os arquivos em ordem de cascata e usa URLs versionadas para invalidar o cache estático.

O registro do carrinho contém `{ itens, proximoId, revisao }`. Cada entrada associa um ID a produto, quantidade, variante, grupo, adicionais e observação. A hidratação resolve e valida os identificadores no catálogo. Nome, endereço e pagamento ficam no estado transitório do checkout. O pedido preparado pode ser copiado, e a confirmação ocorre na conversa com a hamburgueria.

## Mission Control e integração futura

A API FastAPI valida a configuração via Pydantic Settings, gerencia sessões do SQLAlchemy com PostgreSQL 17 e versiona o esquema com Alembic. O PostgreSQL armazena o catálogo administrativo, com categorias relacionais, preços em centavos e grupos de opções documentados no [contrato do catálogo](catalogo.md). Os pedidos comerciais continuam no cardápio. A prontidão consulta o banco e a liveness verifica somente o processo. Saiba como [configurar, testar e diagnosticar a API](../backend/README.md).

A integração futura precisa validar IDs, preços, variantes, disponibilidade, horários, taxa e limites no servidor. A criação de pedidos precisa tratar idempotência e concorrência. As operações de catálogo já aplicam autorização OWNER, CSRF, auditoria e concorrência otimista. A integração comercial ainda precisa congelar preços e nomes nas linhas dos pedidos, bem como validar regiões de entrega e atendimento.

O módulo `backend/app/web/js/money-field.js` formata BRL e converte entradas ao inteiro em centavos. A integração chama `bindMoney`, `setMoney` e `readMoney`. Os limites do campo precisam corresponder ao contrato Pydantic e às constraints aplicáveis do banco.

A iconografia do painel fica em `backend/app/web/js/dashboard-ui.js`. Os SVGs decorativos usam nomes semânticos e os controles mantêm seus rótulos acessíveis. A marca orbital e as animações do login têm implementação própria.

Os controles reutilizáveis ficam em `backend/app/web/css/form-controls.css` e `backend/app/web/js/form-controls.js`. Os módulos declarativos mantêm rótulos, navegação por teclado e preenchimento de formulários. [Design System](design-system.md)

## Testes do site

A [V8.12](../CHANGELOG.md) dividiu o JavaScript e o CSS em módulos e separou testes unitários, integração, navegador e regressão visual. A comparação visual extrai a referência V8.11.5 do Git, commit [`b2f20ce`](https://github.com/RianFernandes69/orbita-088/commit/b2f20ce), serve os dois estados pelo mesmo servidor local e usa Pixelmatch e PNGJS. O Chromium usa fontes locais e relógio controlado. Defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE` para usar o binário instalado no sistema.

Os testes interceptam o WhatsApp. O axe-core é carregado em contexto separado, preservando a política de conteúdo nos testes de checkout. Testes com leitores de tela e dispositivos físicos, revisão jurídica, homologação de cabeçalhos na hospedagem e validação definitiva de pedidos no servidor seguem pendentes.

## Fronteira administrativa

O Mission Control mantém autenticação, permissões e auditoria em uma API independente. Contas e sessões ficam no PostgreSQL. O cardápio mantém o carrinho no navegador. [Arquitetura de autenticação](autenticacao.md)
