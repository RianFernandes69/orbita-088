# Relatório técnico final da retomada V9.8.12

[Operação final V9.8.12](operacao-final-v9812.md) · Conferência offline com `-InspectPrevious`, bloqueio de terceira RUNTIME e aceite WhatsApp vinculado ao SHA integral da RC.

> [RC vigente b3229e2](release-candidate-v9812.md) · As instruções de retomada do checkpoint de 4ac4b40 são históricas. Reconcilie o estado anterior antes de iniciar a nova RC em diretório separado. Não transfira o aceite do WhatsApp.

**NO-GO para liberação.** Falta comprovar o fechamento do staging. Produção permaneceu intacta.

## Estado inicial e histórico

Clone limpo de RianFernandes69/orbita-088 em `feature/mission-control-v9.8.9-homologacao`, base `86375bb83532c2b3f4880d9eccd764dd03a7125e`. O clone não permite avaliar alterações não publicadas da estação anterior. A RC é `4ac4b40`. O orquestrador ganhou rotação por Preview sucessor em `5bef8b5`, retomada e vínculo PostgreSQL em `a6cdf0c` e conferência dos grants antes da seleção da sessão em `86375bb`.

O [registro anterior](aceite-remoto-v9812.md) confirma restore de 15 tabelas, revisão 0012_test_orders, reconciliação e zero sessões restantes no restore. O operador informou aprovação do ensaio d319d41. Preservamos esses resultados sem repetir o ensaio. O erro 255 de limpeza do worktree não determina o resultado da rotação.

## Desenvolvimento e regressão

- No clone, npm run syntax passou, npm run test:unit teve 13 aprovações. Em backend, Python 3.13 com python -m pytest -q teve 139 aprovações, 50 ignorados e zero falhas. PostgreSQL local indisponível.
- Na mesma base, [Mission Control](https://github.com/RianFernandes69/orbita-088/actions/runs/49633772915) e [Validação](https://github.com/RianFernandes69/orbita-088/actions/runs/49633772920) passaram. Reaproveitamos a CI para PostgreSQL descartável, migrations Alembic de ida e volta, readiness e integração. A cobertura automatizada de autenticação, permissões administrativas, sessões e auditoria não comprova os grants reais do staging.
- Apenas backend/.env.example entre os arquivos .env versionados. Nenhum segredo ou checkpoint foi adicionado. A correção documental distingue a situação histórica do aceite vigente nos dois READMEs, CHANGELOG, guia PowerShell, fechamento e aceite remoto. Sem alteração funcional. Para localizar o commit deste relatório, use git log -1 -- docs/retomada-v9812.md.

## Staging e decisão

O wrapper PowerShell encaminha -RotateRuntime como --rotate-runtime. O Cloud Linux não dispõe de PowerShell, cofre autorizado ou estado.json e suite.json originais. Não foi possível confirmar a invocação anterior, a fase de interrupção ou a troca do alias. Nenhuma operação remota de banco ou Preview foi iniciada.

1. Na estação original, preservar %LOCALAPPDATA%/Orbita088/Homologacao-v9812 ou o diretório personalizado. Conferir a revisão do relatório e os passos inventario, rotacao, vercel, preview, suite, limpeza e rotacao_owner. Reconciliar os arquivos originais conforme o [guia](aceite-remoto-v9812.md#finalização-do-ensaio-aprovado). Se houver rollback, resolver antes de continuar.
2. Se rotacao_runtime já estiver aprovado, pular a troca. Se pendente e com pré-requisitos aprovados, usar o [procedimento de retomada](aceite-remoto-v9812.md#retomada-quando-o-supavisor-usa-o-nome-padrão-da-sessão). Conferir runtime_preparacao e reaproveitar a sucessora. Validar proteção, TLS verify-full, grants, sessão, readiness e alias. Transferência, drenagem e revogação dependem das confirmações do operador. Comprovar bloqueio do login antigo.
3. Conferir os aceites neon, lgpd e whatsapp_real e fornecer apenas os faltantes. Gerar o relatório atualizado sem opções de rotação. Exigir os onze passos aprovados, sem interrupção ou rollback. Até lá, manter produção bloqueada.

## Adendo obrigatório · RC b3229e2

O limite de 8.192 caracteres acionava uma URL sem mensagem. Agora o checkout oferece cópia integral sem navegar nesse caso. A função comum mensagemPedido mantém produtos, adicionais e totais nas duas opções. O link aceita instruções de preparo reconhecidas e substitui texto livre por um aviso. Nenhum cálculo do backend mudou.

Em desenvolvimento, 13 testes unitários e 39 cenários Chromium (incluindo ordem de foco e axe em 390 e 1440 px) distintos passaram, incluindo larguras de 320 a 1440 px no checkout, cópia automática e manual, dois produtos com adicional, 16 unidades e referência estável. Três cenários precisaram de nova execução isolada após colisão de arquivos de trace entre processos Playwright. As rotas externas foram interceptadas. Nenhuma mensagem foi enviada.

Em staging, consulta somente de leitura encontrou a role RUNTIME original e outra RUNTIME com LOGIN, sem superusuário ou BYPASSRLS, zero conexões observadas e zero tabelas mission_control em publicações. A ausência momentânea de conexões não identifica o consumidor ativo. Não revogar nem criar outra role sem reconciliar o checkpoint anterior e o alias. Acesso ao Preview protegido indisponível nesta sessão. Android, iOS, Desktop e Web reais seguem pendentes. Produção intacta. **NO-GO**.
