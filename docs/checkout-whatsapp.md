# Checkout e validação do WhatsApp

[Operação final V9.8.12](operacao-final-v9812.md) · Conferência offline com `-InspectPrevious`, bloqueio de terceira RUNTIME e aceite WhatsApp vinculado ao SHA integral da RC.

## Causa raiz e correção

O commit `d0ef6716` (#11) implementou a decisão anterior de privacidade de abrir `wa.me` somente com o número comercial. O corpo ficava no clipboard ou na caixa de cópia manual. O redirecionamento chegava à conversa sem parâmetro `text`. Nenhuma falha de codificação ou do clipboard era necessária para reproduzir o campo vazio.

Agora a ação explícita **Enviar pedido pelo WhatsApp** cria o parâmetro `text` com `URLSearchParams`, com um resumo de itens, adicionais, quantidades, valores e um código `WEB-…` gerado no navegador. Enquanto o preparo permanecer vigente, ele é reutilizado ao copiar e abrir novamente. Mudanças que invalidem o preparo exigem revisar o pedido. O código WEB serve como referência comercial para o registro manual. O número ORB continua sendo emitido pelo painel somente ao registrar.

A navegação continua isolada da janela de origem e não envia a mensagem automaticamente. O checkout não registra texto, URL, código ou dados de cliente em logs. O link é construído após o clique e pode ficar no histórico ou ser processado pelo serviço externo. Nome, endereço, ponto de referência e observações livres ficam fora da URL. Use **Copiar pedido** para ter os dados completos e substitua o rascunho, ou complete as informações diretamente na conversa. O aviso oferece a alternativa de copiar e abrir o aplicativo manualmente. O checkout conserva a cotação atual exigida em `/homologacao/`.

O limite operacional é de 8.192 caracteres na URL já codificada. Acima disso o checkout bloqueia a abertura, mostra um aviso e oferece a mensagem integral selecionável. O gerador rejeita mensagens vazias. O limite é uma margem adotada pelo projeto. Clientes podem aceitar menos ou descartar o preenchimento, situação em que **Copiar pedido** continua disponível. Clipboard negado oferece seleção manual.

## Matriz para homologação protegida

Na RC b3229e2, use pedidos fictícios e confira o rascunho no número esperado. Feche a conversa sem enviar a mensagem.

| Ambiente real | Navegação a conferir                  | Situação |
| ------------- | ------------------------------------- | -------- |
| Android       | Chrome → aplicativo WhatsApp          | Pendente |
| iOS           | Safari → aplicativo WhatsApp          | Pendente |
| Desktop       | Chrome/Edge → WhatsApp Desktop        | Pendente |
| WhatsApp Web  | Navegador desktop com sessão de teste | Pendente |

Em cada ambiente:

1. Prepare um pedido simples e outro com adicionais, várias unidades e observações com acentos, emoji, aspas, +, &, # e quebras de linha. Compare código, itens e valores com **Copiar pedido**. Confirme que nome, endereço e texto livre aparecem somente no texto copiado.
2. Teste também “Sem cebola, molho à parte” no rascunho. Só instruções de preparo reconhecidas entram no link. Reabra a mesma preparação e confirme o código idêntico. Depois altere o carrinho, prepare outro pedido e confira um código diferente. A abertura nunca deve enviar nem gerar pedido no painel.
3. Em pedido acima do limite, confira aviso e cópia integral até a última linha. Negue o clipboard, confira a seleção manual e cole apenas no rascunho fictício. Com pop-up ou preenchimento bloqueado, confirme que a cópia permanece acessível.
4. Na homologação, confira que mudança de preço e falha de API bloqueiam a abertura de um pedido ainda não recotado.

Os testes Playwright interceptam o destino. Eles comprovam o número, a URL e a decodificação no navegador, sem comprovar o preenchimento em aplicativo ou WhatsApp Web real.
