# Pedidos diretos do Órbita no Mission Control

O cardápio integrado em `/homologacao/` pode registrar um pedido pendente no Mission Control e devolver o código ORB depois da gravação. O WhatsApp funciona como contato opcional sobre o pedido já registrado. O cardápio independente continua usando o fluxo de compartilhamento pelo WhatsApp.

## Ativar em homologação

1. Use banco dedicado, dados fictícios e os logins individuais da equipe. Confira a origem HTTPS e aplique `alembic upgrade head` para chegar à revisão `0020_public_order_origin`.
2. Ative `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true`, `MISSION_CONTROL_PUBLIC_ORDERS_ENABLED=true` e mantenha `MISSION_CONTROL_PUBLIC_ORDERS_TEST_MODE=true`. Com o modo de teste, os pedidos do site ficam identificados e fora dos agregados comerciais.
3. Empacote o cardápio com `node tools/preparar-homologacao.mjs`. Publique o catálogo em **Produtos → Publicação**. Para catálogo existente, revise as imagens antes de publicar. As fotos dos hambúrgueres vêm do material já presente no projeto. A correspondência com os itens reais precisa ser aprovada pela loja.
4. No expediente, das 18h às 02h em Fortaleza, entre no cardápio, faça retirada e entrega fictícias e deixe **Pedidos → Em andamento** aberto em outro terminal. A lista consulta o servidor a cada quatro segundos enquanto estiver aberta e visível. Teste reconexão, reenvio com os mesmos dados e cancelamento com motivo. Para ver pedidos encerrados, selecione **Todos** ou **Cancelado**.
5. O número configurado continua sendo o número de teste. Use-o somente conforme a janela combinada. WhatsApp e pagamento não são enviados ou liquidados automaticamente pelo cardápio. O telefone do cliente serve para retorno da loja.

O servidor valida preço, opções, publicação vigente, total e taxas fixas de Tianguá. Região sob consulta exige contato com a loja. Se a resposta se perder, repita com os mesmos dados na mesma aba. O navegador reaproveita a tentativa e o servidor devolve o código original. Limpe o carrinho antes de iniciar uma compra nova. O painel rejeita o uso do código ORB de um pedido direto como referência de um novo lançamento manual.

Por janela de 60 segundos, um IP pode enviar até 48 tentativas de pedido e 60 consultas de endereço. Os limites globais são 240 tentativas de pedido e 360 consultas de endereço por janela. Uma tentativa acima do limite recebe HTTP 429 com orientação para aguardar até 60 segundos.

## Operação, contingência e aceite

- O responsável do turno verifica a fila e o contato do pedido. O suplente acompanha a reconexão e reconcilia registros pelo código ORB.
- Em falha, mantenha uma comanda compartilhada por venda. Antes de lançar manualmente, pesquise se a tentativa já aparece na fila. Anote horário, código, total e status para a conferência no fechamento.
- No primeiro turno autorizado, confronte as primeiras cinco vendas com a fila e os pagamentos. Confirme horários, taxas, catálogo, fotos, acessos, restauração do banco e o canal comercial antes de liberar a versão oficial.
- Para suspender a entrada direta em homologação, desative `MISSION_CONTROL_PUBLIC_ORDERS_ENABLED`. Preserve a migração e histórico dos pedidos já criados. A reversão da migração é bloqueada se houver pedidos diretos no banco. O procedimento de produção deve ser aprovado e executado no destino comercial, com backup verificado e a configuração de ambiente correspondente.

Na entrega, informe o nome oficial da rua e o bairro. O checkout valida os dois juntos na base postal de Tianguá antes de habilitar a confirmação. A validação não exige CEP e não verifica a existência do número informado.
