# Fechamento técnico V9.8.12 e V8.12.14

> Este documento preserva os checkpoints iniciais. Veja a [auditoria final de homologação](homologacao-final.md) para o estado publicado em `ec8be8d` e o aceite comercial pendente.

> [RC vigente b3229e2](release-candidate-v9812.md) · As instruções de retomada do checkpoint de 4ac4b40 são históricas. Reconcilie o estado anterior antes de iniciar a nova RC em diretório separado. Não transfira o aceite do WhatsApp.

V9.8.12 · [Relatório da retomada](retomada-v9812.md) · NO-GO até conferir a rotação RUNTIME e os aceites no checkpoint original. Os registros iniciais abaixo são históricos. A suíte foi informada como aprovada pelo operador e requer reconciliação local.

WA-01 entrou por avanço direto a partir de `83e85d21e65bcb88bc5336f9fddcbfea8f84bd23`. O código WEB continua no resumo e na cópia integral. Nome, endereço, ponto de referência e observações são omitidos do parâmetro `text`. Valores e escolhas publicadas permanecem no resumo. Os produtos publicados devem conter somente informações comerciais. Um pedido extenso usa cópia integral quando a URL ultrapassa o limite do projeto.

Avaliações e catálogo compartilham a implementação de requisição na mesma origem, com rejeição de redirecionamentos e timeout por AbortController. A regressão de Avaliações usa cookie sintético de Preview e verifica leitura e envio com API real, inclusive sem `AbortSignal.timeout`. A CI verifica Python, PostgreSQL, Alembic, empacotamento e a matriz Playwright administrativa e pública. A CSP e os bloqueios Vercel do repositório permanecem vigentes.

## Checklist de aceite manual

- [ ] Em Preview protegido autorizado, conferir SHA, `gru1`, health ready, cookie Secure e origem HTTPS. Publicar catálogo fictício e validar pedido e avaliação por convite.
- [ ] Abrir o rascunho no WhatsApp para Android, iOS, Desktop e Web. Conferir número, código WEB, itens, acentos e valores. Verificar que a URL omite dados de atendimento e observações, que a cópia os mantém e que um novo preparo recebe código diferente. Fechar sem enviar.
- [ ] Confirmar TLS verify-full e CA oficial no Supabase São Paulo usando o runtime do Preview. Registrar revisão `0012_test_orders`, grants mínimos, ausência de exposição pela Data API e Realtime e isolamento da role de aplicação. Não exportar dados reais para este Preview.
- [x] Em ambiente autorizado, comprovar backup cifrado, restauração isolada e reconciliar contagens, valores financeiros, próximo ORB e sessões. Registrar evidência sem incluir dump, DSN ou credenciais no GitHub.
- [ ] Registrar confirmação da revogação da credencial Neon pelo responsável ou por evidência redigida do painel, com data e verificação dos consumidores. A auditoria não considera a credencial revogada com base apenas no runbook.
- [ ] Confirmar prazos de retenção, descarte, atendimento a titulares e condições comerciais dos provedores.

O Cloud protegido, quando disponível, usa dados fictícios e PostgreSQL descartável. Ele permite testar a interface e a API sem representar o Supavisor, a Vercel ou o WhatsApp real. O aceite de produção permanece condicionado às evidências remotas. [Runbook de homologação](implantacao-v989-powershell.md) · [Checklist do WhatsApp](checkout-whatsapp.md) · [Aditivo da auditoria](auditoria-checkout-whatsapp.md)

A [Release Candidate](release-candidate-v9812.md) separa as evidências locais concluídas das verificações pendentes na Vercel, Supabase e Neon.

[Evidências do ensaio aprovado e pendências remotas](aceite-remoto-v9812.md)
