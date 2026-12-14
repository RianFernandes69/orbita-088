# Aditivo da auditoria · checkout do WhatsApp

Base auditada `86937f63848196ed090bd0ee45ae5e5e7065dc9a`, Cardápio V8.12.13 e Mission Control V9.8.11.

**WA-01 · ALTA · Falha funcional.** Ao abrir o checkout, o WhatsApp recebe o número correto e a conversa fica sem o texto do pedido. Na base, `js/pedido.js` cria apenas caminho com o número, `js/interface/checkout.js` abre esse endereço, e os testes exigiam a query vazia. O commit `d0ef6716` documenta a decisão de privacidade. O clipboard funciona como cópia independente e não tem como preencher a conversa pelo redirecionamento.

**Tratamento na branch:** preencher apenas após ação explícita, preservar o código WEB e o texto integral, avisar sobre o uso do link e manter cópia manual. Os testes da branch cobrem conteúdo codificado, repetição, pedidos extensos e cotação. O encerramento em produção depende da matriz de aplicativos reais e da próxima homologação protegida. O parecer e os demais achados da auditoria anterior permanecem válidos. [Causa e matriz de validação](checkout-whatsapp.md)

## Fechamento V9.8.12 e V8.12.14

WA-01 integrado com minimização adicional da URL. F1 de Avaliações e F2 de cobertura de CI foram corrigidos no código. Permanecem pendentes aceite em clientes WhatsApp reais, verificação do ambiente Supabase/Vercel e comprovação de revogação Neon. [Evidências e aceite](fechamento-v9812.md)

A [revisão da Release Candidate](release-candidate-v9812.md#evidência-desta-rodada) confirma, com dados fictícios, a minimização da URL e a preservação dos dados na cópia integral.
