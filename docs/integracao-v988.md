# Integração da V9.8.8

A branch de desenvolvimento reúne a estrutura de `1b53e6c`, o backend auditado de `362bcc65` e a interface especializada de `1a959fd4`. O painel mantém uma barra de período e uma consulta compartilhada. A Visão geral renderiza o resumo operacional, e Relatórios renderiza indicadores, gráficos e exportação em seu próprio contêiner. A confirmação administrativa usa diálogo dedicado e descarta a operação pendente ao receber `403 recent_auth_required`.

## Diagnóstico

- **Produtos e Equipe** são verificados pelas rotas reais e pelos testes de navegador. A falha relatada na antiga prévia continua sem causa confirmada. Para investigar recorrência, registre requisição, status e `X-Request-ID`; procure o mesmo identificador no log protegido e verifique o console para falhas de renderização após HTTP 200.
- **Auditoria** reproduz HTTP 500 e SQLSTATE `42703` em `0011`, pois a consulta depende de `admin_audit.order_id`. O readiness retorna 503 nesse esquema e a API volta a responder 200 após o upgrade. Os logs protegem SQL bruto, valores, credenciais e parâmetros da conexão.
- Os [relatórios de backend](qa-v988-backend-final.md) e [interface](qa-v988-interface-final.md) registram as evidências das branches de origem. A suíte especializada de UI usa dados simulados como complemento da validação isolada da aplicação real.
- O [polimento da inspeção visual](qa-v988-final-polish.md) registra as correções de interface e a validação com PostgreSQL descartável.

## Homologação autorizada

1. Confirme a origem, o projeto Vercel alvo e a URL do banco de homologação. Faça backup, confira a revisão atual e valide o restore em PostgreSQL descartável.
2. Em um banco descartável, execute `python -m alembic upgrade head`, `python -m alembic check` e a suíte integrada. Valide também o upgrade de `0011_privacy_redaction` para `0012_test_orders` com registros legados.
3. Em uma janela autorizada, aplique `0012_test_orders` antes de promover a aplicação. Verifique a revisão Alembic e espere HTTP 200 em `/api/v1/health/ready`. Valide login, Produtos, Equipe, Auditoria, Relatórios e a operação de teste com conta OWNER.
4. Para reverter a aplicação, preserve o esquema e as referências quando compatíveis. O downgrade estrutural é bloqueado na presença de pedidos de teste. Valide retrocesso em ambiente isolado antes de qualquer mudança em homologação.

## Filtros da Vercel

O arquivo público tinha bloqueio apenas para a branch de desenvolvimento. O filtro administrativo aceitava apenas as referências do Mission Control. Uma branch `qa/**` podia acionar o projeto público porque este não tinha exclusão correspondente. Os dois arquivos versionados agora explicitam `git.deploymentEnabled` para bloquear a branch de desenvolvimento e `qa/**`. Confirme a aplicação nos dois projetos quando autorizado. No projeto público preserve o filtro recíproco para referências administrativas. No projeto administrativo preserve a raiz `backend`, a política de TLS e o banco dedicado. O servidor simulado de QA roda localmente e fica fora do pacote público.

O polimento final foi integrado por avanço direto a partir de `6a9b5f2`. O workflow Mission Control inclui o cenário `polish.spec.js` em uma instância local com PostgreSQL descartável e a revisão `0012_test_orders`. [Evidências e reprodução](qa-v988-final-polish.md)
