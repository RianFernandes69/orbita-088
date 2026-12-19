# Matriz de riscos da estabilização local

Atualização dos riscos da auditoria pós-`fc8bab1` para a branch `estabilizacao-local`, retomada em `5889f5a`. Os estados abaixo se referem à validação local. A publicação protegida e os aceites de campo mantêm o estado da auditoria anterior.

| Risco | Estado nesta rodada | Evidência e risco residual |
| --- | --- | --- |
| LCP móvel | Mitigado no servidor local | A/B frio de 5,284 → 3,632 s com movimento reduzido e de 4,748 → 4,180 s com movimento padrão. O candidato foi a foto da Hero. Medição de campo, servidor remoto e cauda das navegações frias seguem em aberto. |
| SEG-01 · Observações confundidas com campos comerciais | Corrigido e aprovado localmente | Quebras CRLF, CR, LF e separadores Unicode ganham demarcação nas continuações. Foram ensaiadas observações contendo valor, desconto, taxa e total. O resumo do link preserva o total e omite texto livre. |
| PRI-01 · Dados pessoais e texto livre no link do pedido | Mitigação anterior confirmada localmente | Cópia integral e link comercial foram verificados separadamente. O envio real pelo WhatsApp permanece sujeito ao aceite R06. |
| PRI-02 · Dados de entrega e observações persistidas | Mitigado no escopo técnico | Os testes verificaram ausência dos campos de entrega nos armazenamentos do carrinho e remoção de observações na limpeza explícita. Prazo de retenção permanece dependente de decisão administrativa. |
| R03/R04/R09 · Minimização, backup, restauração e concorrência | 17 testes aprovados | PostgreSQL 17.12 descartável. Três testes de manutenção de privacidade, um de transferência/restauração e 13 de validação e diagnósticos de conexão. Conferidos escopo da restauração, exclusão de esquemas não selecionados, reaplicação da minimização, registros preservados e valores financeiros. Inventário e expiração de backups reais continuam pendentes. |
| R14 · Compatibilidade do navegador | Aprovado nas suítes locais | Firefox e WebKit cobriram renderização, animações, formulários, persistência, carrinho, adicionais, avaliações e checkout. A cobertura de dispositivos reais permanece em aberto. |
| IMG-01/IMG-02/R22 · Custo e integridade das imagens | Evidência complementar local | Hero prioritária e cards com carregamento sob demanda. Regressão de MIME legado, fallback e comparação visual. As imagens e os seus bytes foram preservados. |
| R24 · Integridade comercial | Contrato aprovado localmente | 45 produtos e 6 categorias conferidos em 390 e 1440 px. Fixture deliberadamente divergente é recusada pelo contrato. Conteúdo do catálogo, preços, taxas e regras de cálculo preservados. |
| ERR-05/R10 · Dados livres nos diagnósticos | Mitigação local anterior confirmada | O teste unitário de classificação por categoria e versão voltou a passar. Retenção e política do fornecedor seguem como dependências externas. |
| R15 · Dependências | Evidência anterior preservada | A rodada anterior registrou zero achados em npm audit e OSV. Nenhuma dependência do aplicativo foi alterada nesta rodada. |
| R01/R02/R05/R06/R07/R13/R17 · Dependências externas | Abertos conforme a auditoria | Identidade e retenção, credenciais, aceite em clientes reais do WhatsApp, decisões comerciais e proteção da branch principal seguem fora da validação local. |

## Consolidação das regressões

- **Firefox e WebKit:** em cada navegador, 78 casos locais de integração e ponta a ponta e quatro comparações visuais passaram no conjunto da rodada inicial e das reexecuções direcionadas. O caso de publicação protegida foi omitido em cada suíte.
- **Foco e recorte:** no WebKit, o link de privacidade passou a entrar no ciclo de Tab do carrinho e a Missão devolveu o foco ao botão de abertura. No Firefox, a verificação da geometria do recorte usa a regra de preenchimento declarada e passou. A comparação visual móvel terminou sem diferença de pixels após neutralizar o ponteiro entre as duas capturas, eliminando a diferença causada pelo estado de hover.
- **Carrinho e checkout:** reexecuções aprovaram recuperação do IndexedDB, persistência de variantes e adicionais, sincronização entre abas, formulário de entrega e retirada, quatro formas de pagamento, cópia integral e limite do link. Destinos do WhatsApp foram interceptados nos ensaios.
- **Privacidade:** 17 de 17 aprovados com dados sintéticos. O PostgreSQL descartável foi encerrado após a rodada.
- **Unidade:** 18 de 18 aprovados. Foram verificados também sintaxe, lint e integridade do diff.
