# Manifesto de entrega V9.8.11 e V8.12.13

Branch de revisão `feature/mission-control-v9.8.11-consolidacao`, baseada no commit `daa71e0273a903f666b51d275c2810a684492d6c`. Os três heads permanecem no histórico da consolidação.

| Origem                                                          | SHA                                        | Entrega preservada                                                                                                                |
| --------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| [PR #17](https://github.com/RianFernandes69/orbita-088/pull/17) | `438ba7e27ee471f2c5e1e0a82b9d5c95d8680012` | Referência comercial única, confirmação para entrega gratuita, idempotência e histórico de pedidos.                               |
| [PR #18](https://github.com/RianFernandes69/orbita-088/pull/18) | `af3eb8ffab55606e082df755cd8b2ab3f4033bb3` | Catálogo publicado, recomendação, cotação, avaliações e checkout pelo WhatsApp em `/homologacao/`. Cardápio independente na raiz. |
| [PR #19](https://github.com/RianFernandes69/orbita-088/pull/19) | `dc5463a5f90290a1c94262a0fa8dde3801c52f54` | Login, animações, scrollbars, Relatórios e deduplicação de consultas em andamento.                                                |

## Contratos e empacotamento

- Mission Control **V9.8.11** em `backend/app/version.py`, compartilhado pela API e pelo rodapé do login. Cardápio **V8.12.13** em `js/config.js` e nos manifestos npm.
- O WhatsApp inicia atendimento. O pedido é registrado no painel, onde a referência é verificada, a taxa é cotada e a gratuidade requer confirmação explícita. [Pedidos](pedidos.md) · [Catálogo publicado](catalogo-publicado.md)
- Os estilos seguem separados entre cardápio e administração. A cotação pública e a criação administrativa mantêm seus contratos próprios. O changelog reúne as três entregas.
- O build da Vercel administrativa usa o empacotador de homologação e mantém a região `gru1`. A revisão de banco continua `0012_test_orders`, sem migration adicional.
- `vercel.json` e `backend/vercel.json` preservam os bloqueios anteriores e bloqueiam a consolidação. A regra de ignorar build administrativo também cobre as branches dos PRs #18 e #19 e a branch consolidada. A homologação e a configuração remota da Vercel ficam fora desta entrega.

## Evidência exigida

- Workflow **Validação** com sintaxe, lint, formatação, testes unitários, integração e interface do cardápio, comparação visual e suíte administrativa de geometria e acessibilidade.
- Workflow **Mission Control** com Python Linux/Windows, PostgreSQL 17/18, Alembic, navegação real, login, movimento reduzido, requisições concorrentes, catálogo, checkout, registro manual, taxas, avaliações e relatórios.
- O cenário real de homologação usa o mesmo produto publicado no cardápio e na cotação administrativa. Confere adicional, taxa paga, entrega gratuita, referência obrigatória, reenvio idempotente e duplicidade.
- O ensaio local de desempenho está documentado no PR #19. A consolidação inclui sua regressão de requisições redundantes no Playwright. Os tempos da Vercel e do Supabase dependem de homologação autorizada. [Benchmark e comparações visuais](refinamento-v9811.md)

## Próxima homologação

Inclui a correção WA-01 do preenchimento no WhatsApp. A promoção depende da revisão do aviso de compartilhamento e do aceite manual em Android, iOS, WhatsApp Desktop e WhatsApp Web, usando exclusivamente pedidos fictícios e sem enviar a mensagem. [Aditivo da auditoria](auditoria-checkout-whatsapp.md) · [Matriz de validação](checkout-whatsapp.md)
