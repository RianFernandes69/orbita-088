# Pedidos administrativos · Mission Control V9.8.8

## Operação

Em **Pedidos**, selecione **Novo pedido**, identifique o cliente e informe retirada ou entrega, forma de pagamento e o endereço quando aplicável. O seletor carrega automaticamente itens disponíveis na ordem do cardápio e mostra miniaturas e preços base. Pesquise pelo nome ou filtre pelo tipo e categoria. Adicione o item, ajuste a quantidade e escolha as opções. Os adicionais selecionados ficam destacados junto aos respectivos acréscimos. A cotação é calculada no servidor após mudanças nos itens, taxas ou descontos. O botão **Calcular total** permite atualizar a cotação antes de confirmar o registro. O resumo separa os valores por item, subtotal, taxa e desconto. O total calculado fica visível junto às ações enquanto a cotação está atualizada.

A referência do WhatsApp é opcional. Use um identificador estável da mensagem ou do pedido quando disponível. O painel registra a forma de pagamento informada e não cobra nem confirma liquidação.

Pedidos em elaboração permitem editar itens, quantidades, adicionais e observações. Após registrar, os dados comerciais formam um snapshot. O painel aceita alterações de status e motivo, incluindo cancelamento.

Visão geral e Relatórios usam a API de pedidos. Faturamento, ticket médio, ranking e CSV estão disponíveis ao proprietário. O recebimento pelo WhatsApp continua sendo registrado manualmente.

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

Pedidos comerciais concluídos podem gerar um [convite para avaliação](avaliacoes.md) a partir dos detalhes.

## Pedidos de teste

Na criação, o OWNER pode enviar `is_test: true` em `POST /api/v1/admin/orders`. O padrão é `false`. Para um pedido já criado, o OWNER abre os detalhes e confirma **Classificar como teste**. Confira o código ORB e a identificação do pedido de R$ 54,00 antes de usar essa operação. O valor por si só não identifica um pedido de teste.

| Rota abaixo de `/api/v1/admin/orders` | Resultado                                                         |
| ------------------------------------- | ----------------------------------------------------------------- |
| `PATCH /{id}/test`                    | Classifica um pedido existente e retorna os detalhes atualizados. |
| `POST /{id}/test/delete`              | Arquiva um pedido previamente classificado e responde 204.        |

As duas mutações usam `{ revision, confirmed: true, reason }`. A justificativa deve ter entre 1 e 400 caracteres após remoção de espaços externos. Perfil sem permissão recebe 403. A classificação e o arquivamento exigem login realizado há até 15 minutos. Após `403 recent_auth_required`, o proprietário deve sair, entrar e abrir uma nova confirmação. Renovar a sessão não estende essa janela. Estado ou revisão incompatíveis recebem 409. Após arquivamento, o registro sai da lista e os detalhes retornam 404. A API conserva o pedido, itens, número ORB, eventos e referências. Convites associados são expirados na mesma transação. Uma repetição idêntica, pelo mesmo responsável e com a mesma revisão e justificativa, preserva o resultado sem duplicar eventos enquanto elegível. Avaliações desses pedidos saem dos canais públicos e administrativos. Evite incluir dados pessoais nas justificativas.

A migration `0012_test_orders` adiciona os marcadores `is_test` e `deleted_at`, ação nos eventos de pedido e referência de pedido na auditoria. Faça o upgrade em banco isolado antes da integração. O downgrade é bloqueado quando existem pedidos classificados, pois a reversão perderia a classificação e suas referências de auditoria.

## Relatórios

`GET /api/v1/admin/orders/metrics` aceita `period=today|yesterday|week|month30|month|custom`. O modo `custom` exige `start` e `end` no formato ISO e aceita até 366 datas. As datas locais são inclusivas em America/Fortaleza. Cada consulta usa um instante consistente do banco. A comparação usa as datas imediatamente anteriores, na mesma quantidade de dias do calendário. Hoje e Este mês incluem o dia corrente, que pode estar em andamento.

- `period`, `previous`, `daily`, `total`, `counts`, `recent`, `hours`, `fulfillment` e `cancellation_rate` descrevem registros pela data de criação. Status refletem a situação atual. A taxa é cancelados divididos por registrados, com valor nulo quando o total é zero.
- Para OWNER, `completed`, `revenue_cents` e `average_cents` usam a data de conclusão. O pagamento registrado em `payment` usa a data de registro. `reconciled_cents` é nulo porque o sistema ainda não tem fonte de conciliação.
- `top_products` e `top_product_revenue` trazem até dez itens ordenados por quantidade e por receita de linha, respectivamente. Produtos e combos são agrupados pelo identificador e tipo, com o nome do snapshot mais recente no período. A receita de linha inclui promoções e adicionais e antecede o desconto geral e a taxa de entrega.
- A exportação CSV usa esse mesmo resultado e inclui séries, distribuições, comparação, taxas e rankings. Valores monetários são exportados em centavos.

Pedidos de teste ficam fora de todos os agregados. Um pedido registrado em um dia e concluído no seguinte contribui para o faturamento e a quantidade concluída no segundo dia. Essa diferença de datas explica como o painel anterior podia mostrar faturamento sem pedidos registrados no período.

A Visão geral apresenta os três primeiros itens do ranking por quantidade, com receita operacional da linha e acesso por teclado ao ranking completo. A lista de pedidos destaca código ORB, modalidade, status e preço. O editor mantém os controles de orçamento e registro no rodapé.

O [aceite da integração V9.8.9](integracao-v989.md) inclui verificação de valores históricos, vínculos, avaliações e sequência ORB durante a transferência.
