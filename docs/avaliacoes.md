# Avaliações verificadas · Mission Control V9.8.1

Em Pedidos, abra os detalhes de um pedido concluído e gere um convite. Compartilhe o link em privado com o cliente. Um novo convite invalida o anterior. O convite expira após 30 dias ou após o primeiro envio. O PostgreSQL guarda somente o hash do token. O link usa um fragmento, removido pelo formulário ao abrir, e o cliente também pode colar o token no formulário.

O cliente informa um nome público, escolhe de uma a cinco estrelas e pode escrever até 1.000 caracteres. A avaliação entra em moderação e só aparece publicamente quando publicada. Revise nomes, comentários e respostas para evitar exposição de dados pessoais. Modere abuso, spam e violações de privacidade pelo mesmo critério para todas as notas.

Proprietários e funcionários podem abrir **Avaliações** e filtrar por data, nota, situação ou texto. Funcionários têm acesso de leitura aos indicadores, comentários e respostas existentes. A busca também aceita o código ORB completo. A média, a distribuição, a evolução e o campo `pending` da API administrativa consideram os filtros. O índice de satisfação divide as notas de quatro e cinco estrelas pelo total filtrado e fica indisponível quando não há respostas. A média pública inclui todas as notas publicadas. Somente proprietários podem responder e mudar a situação. A ação de salvar aplica a situação e a resposta oficial em conjunto. Use **Oculta** para retirar uma avaliação publicada e preservar o registro. A auditoria registra pedido, responsável, ação e horário.

## API

As rotas usam o prefixo `/api/v1`. As escritas exigem a origem configurada e o cabeçalho `X-Mission-Control: 1`. Mantenha a sessão administrativa e os cookies conforme o [guia de autenticação](autenticacao.md).

| Método e rota                                | Acesso e resultado                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| POST `/admin/reviews/invitations/{order_id}` | Operador autenticado. Emite um token para pedido concluído sem avaliação.                                       |
| GET `/reviews?offset=0`                      | Público em homologação. Retorna média, distribuição, total e até 20 avaliações publicadas.                      |
| POST `/reviews`                              | Público em homologação. Recebe `token`, `rating`, `name` e `comment` opcional. Responde 201 ao receber.         |
| GET `/admin/reviews`                         | OWNER e EMPLOYEE. Aceita `q`, `rating`, `status`, `start`, `end` e `offset`. As datas usam `America/Fortaleza`. |
| PATCH `/admin/reviews/{order_id}`            | OWNER. Recebe `status`, `revision` e `reply`. Retorna 409 para revisão desatualizada.                           |

As respostas públicas omitem identificadores do pedido e dados de contato. O backend valida o estado do pedido e serializa a emissão e o consumo por pedido. A chave primária impede duplicatas. O envio tem limites por cliente e globais, compartilhados entre instâncias da API pelo banco e separados do limite de login. As telas renderizam nomes, comentários e respostas como texto.

## Migração e testes

Em um ambiente isolado, execute `python -m alembic upgrade head` no diretório `backend`. Confirme `0008_reviews` e execute `python -m alembic check`. Habilite `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true` na instância de homologação que serve `/homologacao/`. Siga o procedimento de backup e implantação do [catálogo publicado](catalogo-publicado.md).

Rode `python -m pytest tests/test_reviews.py` com `MISSION_CONTROL_TEST_DATABASE_URL` apontando para um banco descartável. O cenário cobre emissão, renovação, validação, concorrência, permissões, moderação, indicadores e limite de envio. Para o fluxo no navegador, configure `MC_TEST_OWNER` e `MC_TEST_PASSWORD` com uma conta descartável e rode `npx playwright test -c mission-control.playwright.config.js orders.spec.js` na raiz com a API local.

A classificação de um pedido como teste impede emissão e resgate de convites e exclui sua avaliação das consultas públicas e administrativas. Os registros associados são preservados.

A classificação ou o arquivamento de um pedido expira seus convites na mesma transação. Avaliações associadas permanecem armazenados para fins de integridade, sujeitos às regras de retenção.
