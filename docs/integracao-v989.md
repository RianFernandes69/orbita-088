# Integração da V9.8.9

A branch parte de `f77be8f` e preserva `7befdf1` no histórico. As entregas `qa/v989-supabase-audit` e `feature/mission-control-v9.8.9-layout` ainda estavam ausentes no remoto durante a preparação. A validação final da interface e das otimizações de comunicação depende da entrega de layout.

O ensaio de transferência cobre catálogo, imagens, convites, avaliações, sessões, auditoria, valores financeiros e sequência ORB. Um manifesto com valores financeiros divergentes provoca falha após a cópia e verifica a reversão dos dados e da sequência. O mesmo destino isolado aceita a restauração válida em seguida. A revisão permanece `0012_test_orders`. Os contratos da API e o modelo de permissões da base Supabase continuam em vigor. Consulte [arquitetura](arquitetura.md), [segurança](seguranca-privacidade.md) e [migração](migracao-supabase.md).

## Desempenho local

PostgreSQL 16 descartável em loopback, 5.000 pedidos sintéticos, 20 amostras sequenciais por rota. Tempos do cliente ASGI em milissegundos. O proxy do ensaio acrescentou 30 ms de RTT entre API e banco. A coluna SQL conta comandos observados no SQLAlchemy e não inclui todas as trocas do protocolo ou verificações do pool.

| Rota                  | P50 / P95 local | P50 / P95 com RTT adicional | SQL por requisição |
| --------------------- | --------------: | --------------------------: | -----------------: |
| Login                 | 138,17 / 201,41 |             493,51 / 630,15 |                  6 |
| Logout                |   11,21 / 24,37 |             237,95 / 279,76 |                  4 |
| Readiness aquecido    |     1,92 / 3,51 |             156,24 / 164,70 |                  2 |
| Perfil                |    3,33 / 10,91 |             124,57 / 132,61 |                  1 |
| Métricas e relatórios |   20,67 / 34,94 |             316,38 / 347,44 |                  7 |
| Pedidos               |   20,24 / 60,29 |             234,22 / 292,74 |                  3 |
| Equipe                |    8,44 / 16,83 |             155,56 / 171,23 |                  2 |
| Auditoria             |   11,47 / 23,33 |             158,53 / 176,86 |                  2 |
| Categorias            |    7,02 / 24,76 |             156,13 / 174,77 |                  2 |
| Produtos              |    8,01 / 23,73 |             187,46 / 190,38 |                  3 |
| Combos                |    6,58 / 16,49 |             222,24 / 240,04 |                  4 |

A primeira leitura de readiness mediu 54,34 ms em loopback e 567,21 ms com RTT adicional. Os parâmetros do Argon2 foram preservados. Repita as verificações com o Supavisor e a Vercel reais durante a homologação.

No navegador, após autenticar, a abertura emitiu três GETs da API, para perfil, métricas e readiness. Com atraso sintético de 100 ms por GET na navegação, Relatórios, Pedidos, Avaliações e Configurações emitiram um GET cada. Produtos emitiu duas consultas de dados e três imagens. Equipe e a abertura da aba de Auditoria emitiram uma consulta cada. A amostra descreve a interface herdada.

Os critérios de aprovação e os procedimentos de backup, restauração, retorno com novas gravações e rotação de credenciais estão no [roteiro PowerShell](implantacao-v989-powershell.md).

## Validação de tema e sincronização

A investigação no Chromium observou a mudança do atributo de tema antes da atualização de todas as cores calculadas. A paleta agora usa o atributo no próprio elemento do painel e o cabeçalho da categoria define cor e fundo no mesmo escopo. O teste alterna ambos os temas duas vezes com a categoria aberta e valida as cores calculadas e o axe.

Filtros enviados durante o primeiro carregamento do catálogo compartilham a consulta de categorias em andamento. Alterações de produtos, categorias e disponibilidade iniciam uma leitura nova. As respostas de filtros substituídos continuam descartadas pelo identificador da consulta.

O aceite remoto ainda requer Supabase São Paulo isolado, TLS com verificação de hostname, conferência de roles e a repetição das medições em infraestrutura real. A revisão de segurança inclui o desenho de [MFA e recuperação](autenticacao.md#mfa-e-recuperação) para homologação futura.

## Repetição de latência dos relatórios

Cinco rodadas locais com PostgreSQL 16 descartável, 5.000 pedidos sintéticos, 30 amostras sequenciais por rota e 30 ms de RTT adicional entre aplicação e banco. O P95 dos relatórios foi 423,22, 478,86, 381,63, 357,30 e 352,56 ms. A mediana dos P95 foi 381,63 ms. Em Pedidos, a mediana foi 240,17 ms. As consultas observadas por requisição ficaram em sete e três, respectivamente.

Uma rodada adicional com telemetria registrou a mediana de 251,83 ms nas operações SQL dos relatórios e 0,49 ms na montagem da resposta. A diferença inicial de 347 para 360 ms cabe na variação observada. As rodadas demonstram sensibilidade da cauda, mas não isolam mudança de código nem estabelecem uma regressão causal. O contrato, a consulta e os controles de consistência foram preservados. Faça uma medição pareada em infraestrutura isolada antes de estabelecer um orçamento de P95 para São Paulo.

### Isolamento do custo de rede

No mesmo PostgreSQL descartável, com 5.000 pedidos e 25 amostras sequenciais por configuração, o P95 de Relatórios passou de 11,56 ms em loopback a 343,38 ms com 30 ms adicionais de RTT. O total observado permaneceu em sete comandos SQL por requisição. A mediana da fase SQL passou de 6,75 a 252,07 ms e a montagem da resposta ficou abaixo de 0,5 ms em ambos os ensaios. As fases se sobrepõem. O tempo de retenção de conexão e a autenticação incluem trabalho já contado em outras fases.

O resultado aponta para o custo das idas ao banco no cenário simulado. A próxima medição útil é a do mesmo recorte entre uma Function de homologação em São Paulo e o pooler em modo sessão, anotando conexões e carga. Nenhum ajuste de pooling, segurança ou apresentação foi aplicado neste ensaio.

### Ensaio pareado da agregação financeira

O mesmo banco descartável com 5.000 pedidos recebeu 25 amostras sequenciais por configuração. A agregação de valores por dia e a janela anterior passaram a compartilhar a leitura das conclusões. Relatórios caiu de sete para seis comandos SQL por requisição. O P95 observado foi de 18,66 para 11,63 ms em loopback e de 355,60 para 303,31 ms com 30 ms adicionais de RTT. O teste cobre o corte em meia-noite de Fortaleza e a receita na janela anterior. Estes números caracterizam o ensaio local.

Conforme o diagnóstico informado pelo operador, o Supabase de São Paulo usa Session Pooler e TLS verify-full, com revisão 0012 aplicada e grants aprovados. A sonda de 20 amostras registrou P50 de 57,48 ms, P95 de 59,26 ms e conexão inicial de 607,66 ms. A medição veio da estação do operador. Transferência, Functions em gru1 e as medições da aplicação remota aguardam aceite separado.
