# Pedidos administrativos · Mission Control V9.8.7

## Operação

Em **Pedidos**, selecione **Novo pedido**, identifique o cliente e informe retirada ou entrega, forma de pagamento e o endereço quando aplicável. O seletor carrega automaticamente itens disponíveis na ordem do cardápio e mostra miniaturas e preços base. Pesquise pelo nome ou filtre pelo tipo e categoria. Adicione o item, ajuste a quantidade e escolha as opções. Os adicionais selecionados ficam destacados junto aos respectivos acréscimos. A cotação é calculada no servidor após mudanças nos itens, taxas ou descontos. O botão **Calcular total** permite atualizar a cotação antes de confirmar o registro. O resumo separa os valores por item, subtotal, taxa e desconto. O total calculado fica visível junto às ações enquanto a cotação está atualizada.

A referência do WhatsApp é opcional. Use um identificador estável da mensagem ou do pedido quando disponível. O painel registra a forma de pagamento informada e não cobra nem confirma liquidação.

Pedidos em elaboração permitem editar itens, quantidades, adicionais e observações. Após registrar, os dados comerciais formam um snapshot. O painel aceita alterações de status e motivo, incluindo cancelamento.

Relatórios dedicados e dados do estabelecimento ainda aguardam integração. Os indicadores de pedidos na Visão geral usam a API, com faturamento e ticket médio disponíveis ao proprietário. O recebimento pelo WhatsApp continua sendo registrado manualmente.

## Preços e snapshots

- O servidor carrega preços e disponibilidade de produtos, categorias e combos. A seleção precisa respeitar opções ativas, variações e limites de cada grupo.
- A promoção vigente de menor preço aplica-se ao preço base do produto, sem acumular promoções. Variações e adicionais são somados depois. O preço fixo de um combo já inclui seus componentes e as variações configuradas, sem reaplicar promoções de produtos. Apenas as opções extras não incluídas são somadas.
- O subtotal soma os preços unitários multiplicados pelas quantidades. O total soma a taxa de entrega e subtrai o desconto manual. A retirada não admite taxa. O desconto manual fica limitado ao subtotal e exige autorização de proprietário.
- Todos os valores são centavos inteiros. Subtotal e total são limitados a R$ 999.999,99. A confirmação revalida a revisão do catálogo, a disponibilidade e a cotação. Se mudarem, a API recusa o registro com 409. Um pedido registrado mantém nomes, opções, componentes e preços mesmo que o catálogo seja editado depois.

A mesma chave de idempotência devolve o pedido original para a mesma solicitação do mesmo operador. Reutilização com dados diferentes ou referência externa duplicada recebe 409. Sem uma referência externa, o sistema deixa dois pedidos iguais serem registrados intencionalmente com chaves distintas.

## Status e auditoria

`Pendente → Confirmado → Em preparo → Pronto`. Para retirada, **Pronto** pode avançar para **Concluído**. Para entrega, deve passar primeiro por **Saiu para entrega**. Antes da conclusão, o operador pode cancelar com motivo obrigatório. **Concluído** e **Cancelado** são estados terminais.

O registro inicial e cada alteração gravam operador, data, revisão, status anterior e novo status. A atualização exige a revisão corrente e trava a linha do pedido durante a transação. Os detalhes separam código ORB, cliente e status do resumo financeiro. Cada item apresenta a quantidade, o valor registrado e as opções e observações. O histórico e a atualização de status têm áreas dedicadas. O painel evita expor dados do cliente nos logs gerais.

O acesso de funcionários a identificadores do cliente segue o estágio do pedido. Veja o [inventário e regras de visualização](seguranca-privacidade.md#inventário-e-acesso).

## Indicadores financeiros

Os períodos seguem o calendário de `America/Fortaleza`. O total e a distribuição por status usam a data de registro e incluem pedidos cancelados. O faturamento operacional soma o valor final de pedidos concluídos **pela data de conclusão**, já com descontos e taxas. O ticket médio divide esse faturamento pela quantidade concluída, arredondado ao centavo mais próximo. Sem conclusões, ambos são zero. Esses totais não são conciliação bancária, valores efetivamente pagos ou relatório contábil.

## API e migração

Rotas sob `/api/v1/admin/orders`, restritas a operadores autenticados. Operações de escrita validam origem e cabeçalho do painel.

| Método | Caminho        | Resultado                                                                                                     |
| ------ | -------------- | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/`            | Lista com busca por cliente, telefone, referência ou código, filtros por status e modalidade, limite e offset |
| GET    | `/catalog`     | Catálogo operacional de produtos e combos, com pesquisa, paginação e ordem por categoria.                     |
| POST   | `/quote`       | Totais e token de cotação para confirmar o registro                                                           |
| POST   | `/`            | Cria pedido com chave idempotente, ou retorna a repetição exata                                               |
| GET    | `/{id}`        | Pedido, snapshots, histórico e transições disponíveis                                                         |
| PATCH  | `/{id}/status` | Transição auditada com revisão e motivo quando necessário                                                     |
| GET    | `/metrics`     | Indicadores por período. Agregados financeiros apenas para o proprietário                                     |

A migração `0005_admin_orders` cria `admin_orders` e `admin_order_events`. Para ambiente local, instale as dependências conforme o [README do backend](../backend/README.md) e execute `python -m alembic upgrade head`. A reversão é bloqueada se houver pedidos gravados. Inclua os pedidos na política de retenção e nos backups do PostgreSQL, com acesso restrito a esses dados.

A integração automática com WhatsApp, pagamentos online, conciliação, validação automática de região/taxa, séries históricas e relatórios completos ficam fora desta versão.

## Validação

Na validação local, passaram 36 testes Python com PostgreSQL, nove testes de navegador do painel e as suítes públicas com 13 testes unitários e 45 de navegador. A migração foi aplicada, revertida em banco vazio, reaplicada e conferida com `alembic check`. A prévia usa um banco à parte, com contas e pedidos fictícios.

A revisão `0007_order_number` usa uma coluna de identidade PostgreSQL com restrição de unicidade. Cada pedido recebe um código público no formato `ORB-000001`. Pedidos anteriores recebem um código na migração e mantêm seus UUIDs. A sequência pode ter lacunas, inclusive após tentativas concorrentes. Cancelamentos preservam o código. A revisão `0009_order_number_immutable` rejeita renumeração no PostgreSQL. Uma busca com o código ORB completo retorna o pedido identificado pelo código; a referência de WhatsApp continua sendo um campo separado. As rotas de detalhes e atualização mantêm o UUID e exigem sessão.

O formulário mantém o cabeçalho e as ações visíveis durante a rolagem. A seleção respeita as opções ativas e os limites do grupo, e a cotação usa o servidor. A quantidade do item aplica-se à configuração selecionada. Para combinações por unidade, inclua linhas separadas com as opções correspondentes.

Pedidos concluídos podem gerar um [convite para avaliação](avaliacoes.md) a partir dos detalhes.

Relatórios reutiliza `GET /api/v1/admin/orders/metrics`. O ranking usa nomes, quantidades e identificadores dos itens gravados nos pedidos concluídos no período de conclusão. Combos contam como itens vendidos. Renomeações do catálogo não alteram os nomes já gravados.
