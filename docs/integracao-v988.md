# Integração da V9.8.8

A branch de desenvolvimento reúne a estrutura de `1b53e6c`, o backend auditado de `362bcc65` e a interface especializada de `1a959fd4`. O painel mantém uma barra de período e uma consulta compartilhada. A Visão geral renderiza o resumo operacional, e Relatórios renderiza indicadores, gráficos e exportação em seu próprio contêiner. A confirmação administrativa usa diálogo dedicado e descarta a operação pendente ao receber `403 recent_auth_required`.

## Diagnóstico

- **Produtos e Equipe** são verificados pelas rotas reais e pelos testes de navegador. A falha relatada na antiga prévia continua sem causa confirmada. Para investigar recorrência, registre requisição, status e `X-Request-ID`; procure o mesmo identificador no log protegido e verifique o console para falhas de renderização após HTTP 200.
- **Auditoria** reproduz HTTP 500 e SQLSTATE `42703` em `0011`, pois a consulta depende de `admin_audit.order_id`. O readiness retorna 503 nesse esquema e a API volta a responder 200 após o upgrade. Os logs protegem SQL bruto, valores, credenciais e parâmetros da conexão.
- Os [relatórios de backend](qa-v988-backend-final.md) e [interface](qa-v988-interface-final.md) registram as evidências das branches de origem. A suíte especializada de UI usa dados simulados como complemento da validação isolada da aplicação real.
- O [polimento da inspeção visual](qa-v988-final-polish.md) registra as correções de interface e a validação com PostgreSQL descartável.

## Desempenho do login

A base `eb49bf0` e o fechamento foram comparados em Chromium 156 headless, com viewport de 390 × 844, DPR 2, CPU simulada a 4× e movimento normal. Foram três amostras de 2,5 s por versão, alternando a ordem, com as mesmas entradas e recursos servidos localmente. O teste de digitação inseriu o mesmo endereço com intervalo de 25 ms entre teclas.

| Mediana                                                  | Release Candidate | Fechamento |
| -------------------------------------------------------- | ----------------: | ---------: |
| Tempo de tarefas na thread principal na janela de 2,5 s  |          2.069 ms |   1.199 ms |
| Recomputações de estilo                                  |               149 |        116 |
| Animações CSS/WAAPI ativas                               |                94 |          9 |
| P95 entre evento de tecla e o próximo callback de quadro |             20 ms |      14 ms |

O último indicador é uma aproximação de capacidade de resposta, sem medição de INP ou de tela física. As estrelas mantêm densidade, matizes e períodos independentes de brilho em um canvas. A órbita preserva suas fórmulas, trajetória e relógio de 1,3×. Órbita, partículas e estrelas atualizam em cadências distintas. A frequência de atualização cai enquanto um campo do login está em foco. O observador de interseção e a visibilidade da página suspendem os efeitos correspondentes. As estrelas cadentes, os brilhos e os anéis mantêm seus ciclos CSS. A preferência por movimento reduzido oferece uma cena estática.

`login-motion.spec.js` cobre movimento, pausa, retomada, digitação e alteração da preferência de movimento. O resultado de laboratório ainda precisa de inspeção em aparelho físico durante a homologação.

## Homologação autorizada

1. Confirme o SHA aprovado, a origem HTTPS, os projetos e o branch Neon de homologação. Use a conexão direta com credenciais protegidas e registre a revisão Alembic. Gere um backup atualizado do Neon de homologação com `pg_dump --format=custom --no-password`, usando as variáveis libpq e um arquivo de senha protegido. Guarde o arquivo com acesso restrito e registre data, ambiente e checksum.
2. Confira o arquivo com `pg_restore --list` e **restaure** uma cópia num banco descartável, usando `pg_restore --exit-on-error`. Compare a revisão, contagens das tabelas principais e vínculos de pedidos e auditoria. Em seguida, valide a migração e os smoke tests nessa cópia.
3. Confira as configurações remotas dos dois projetos Vercel. Confirme os diretórios raiz, branches de destino, filtros de QA e separação das variáveis do cardápio e do painel. Verifique TLS no Neon de homologação com `sslmode=verify-full`, nome de host correto e CA verificada (Certifi por padrão na aplicação). Exija HTTPS, cookie Secure e origem exata no painel.
4. Em janela autorizada, suspenda gravações, reconfirme destino e backup, e verifique `python -m alembic current`. Para a base publicada em `0011_privacy_redaction`, execute `python -m alembic upgrade 0012_test_orders`. Confirme a revisão e execute `python -m alembic check` antes da promoção do SHA aprovado. A `0012_test_orders` é a única revisão adicional sobre a base publicada.
5. Depois da promoção autorizada, exija HTTP 200 em `/api/v1/health/ready`. Valide login OWNER e restrições de funcionário, Produtos, Equipe, Auditoria, Relatórios, arquivamento em pedido de teste autorizado e o cardápio público separado. Correlacione respostas inesperadas pelo `X-Request-ID` e reabra gravações após o aceite.
6. No rollback, suspenda gravações e volte para o artefato anterior se ele for compatível com o esquema. Preserve a revisão e os vínculos. O downgrade estrutural é bloqueado na presença de pedidos de teste. Se for preciso restaurar, valide o backup em um banco separado e reconcilie as gravações posteriores antes de trocar a conexão.
7. Após homologação e promoção, sincronize os clones locais com `git fetch --prune origin`. Confira `git status` e a referência aprovada. Atualize branches rastreadas com `git pull --ff-only` e trate divergências locais antes de prosseguir.

## Filtros da Vercel

O arquivo público tinha bloqueio apenas para a branch de desenvolvimento. O filtro administrativo aceitava apenas as referências do Mission Control. Uma branch `qa/**` podia acionar o projeto público porque este não tinha exclusão correspondente. Os dois arquivos versionados agora explicitam `git.deploymentEnabled` para bloquear a branch de desenvolvimento e `qa/**`. Confirme a aplicação nos dois projetos quando autorizado. No projeto público preserve o filtro recíproco para referências administrativas. No projeto administrativo preserve a raiz `backend`, a política de TLS e o banco dedicado. O projeto público exclui evidências, ferramentas, fixtures e suítes de QA pelo `.vercelignore` da raiz. O projeto administrativo usa `backend/.vercelignore` para excluir testes e dependências de desenvolvimento. O empacotador da homologação copia apenas HTML público e os diretórios `css`, `fonts`, `images` e `js`. As regras foram verificadas localmente em uma cópia limpa, sem build remoto.

O polimento final foi integrado por avanço direto a partir de `6a9b5f2`. O workflow Mission Control inclui os cenários `polish.spec.js` e `login-motion.spec.js` em uma instância local com PostgreSQL descartável e a revisão `0012_test_orders`. [Evidências e reprodução](qa-v988-final-polish.md)
