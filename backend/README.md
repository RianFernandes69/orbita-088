# Órbita 088 — Mission Control V9.1

API administrativa em Python 3.13, FastAPI, SQLAlchemy e PostgreSQL 17. Execute os comandos deste guia a partir de `backend/`, exceto quando indicado.

## Ambiente local

Em PowerShell, com Python 3.13 e Docker Compose disponíveis:

```powershell
cd backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
code .env
```

No arquivo, substitua `CHANGE_ME` por uma senha exclusiva de desenvolvimento em hexadecimal. A URL local usa a senha por interpolação. Para um banco externo, configure a URL completa do Psycopg e codifique caracteres reservados da senha na URL. As variáveis do processo têm prioridade sobre o arquivo. Preserve qualquer `.env` existente e adapte as chaves usando o exemplo.

| Variável | Finalidade |
| --- | --- |
| `POSTGRES_PASSWORD` | Senha do banco local do Compose. |
| `MISSION_CONTROL_DATABASE_URL` | URL `postgresql+psycopg://...` usada pela API e pelo Alembic fora do Compose. Dentro do Compose a URL usa o serviço `db`. |
| `MISSION_CONTROL_CORS_ORIGINS` | Lista JSON de origens exatas, como `["http://localhost:5173"]`. O padrão é `[]`. |
| `MISSION_CONTROL_DOCS_ENABLED` | Habilita Swagger e OpenAPI. O padrão da aplicação é `false` e o exemplo local habilita a documentação. |

Com Docker Compose:

```powershell
docker compose up -d --build --wait
docker compose exec api python -m alembic upgrade head
Invoke-RestMethod http://127.0.0.1:8010/api/v1/health/ready
docker compose down
```

O Compose publica as portas 5432 e 8010 somente na interface de loopback. `docker compose down` preserva os dados no volume local. A senha inicial de um volume existente é mantida pelo PostgreSQL.

## Executar e depurar no VS Code

Para usar o PostgreSQL do Compose e executar a API no interpretador do VS Code, pare a API em contêiner se estiver usando a porta 8010 e inicie apenas o banco:

```powershell
docker compose stop api
docker compose up -d --wait db
if (!(Test-Path .venv\Scripts\python.exe)) { py -3.13 -m venv .venv }
.\.venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8010 --no-access-log
```

No Linux, use `python3.13 -m venv .venv` e `.venv/bin/python` nos comandos equivalentes.

No VS Code com as extensões Python e Python Debugger, abra a pasta `backend` e selecione `.venv\Scripts\python.exe` com **Python: Select Interpreter**. Para usar breakpoints, crie uma configuração local em `.vscode/launch.json` e execute com F5 após parar o Uvicorn do terminal:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Mission Control",
      "type": "debugpy",
      "request": "launch",
      "module": "uvicorn",
      "args": ["app.main:app", "--host", "127.0.0.1", "--port", "8010", "--no-access-log"],
      "cwd": "${workspaceFolder}"
    }
  ]
}
```

Abra [Swagger](http://127.0.0.1:8010/docs) ou solicite [OpenAPI](http://127.0.0.1:8010/openapi.json) com a documentação habilitada.

| Rota GET | Comportamento |
| --- | --- |
| `/status` | Rota inicial compatível com a verificação de processo. |
| `/api/v1/health/live` | HTTP 200 com `{"status":"ok"}` enquanto a aplicação responde. |
| `/api/v1/health/ready` | HTTP 200 se o PostgreSQL executa a consulta de verificação. HTTP 503 se estiver indisponível ou sem configuração. |

## Testes e migrations

```powershell
.\.venv\Scripts\python.exe -m pytest -m "not postgres"
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic check
```

Com o banco de desenvolvimento iniciado e migrado, copie no comando abaixo a URL **resolvida** do seu banco de teste:

```powershell
$env:MISSION_CONTROL_TEST_DATABASE_URL = 'postgresql+psycopg://mission_control:SUA_SENHA_HEXADECIMAL@127.0.0.1:5432/mission_control'
.\.venv\Scripts\python.exe -m pytest
Remove-Item Env:MISSION_CONTROL_TEST_DATABASE_URL
```

A revisão inicial estabelece o histórico do Alembic sem tabelas de negócio. Ao introduzir modelos, importe-os explicitamente em `alembic/env.py` para registrá-los em `Base.metadata`. Gere a revisão com `python -m alembic revision --autogenerate -m "descricao"`, revise o SQL e exercite upgrade e downgrade em um banco descartável. Rode as migrations separadamente da inicialização da API. A sonda de prontidão verifica a conexão e uma consulta SQL. A revisão do esquema é verificada separadamente pelo Alembic.

Os arquivos `requirements.txt` e `requirements-dev.txt` fixam versões e hashes. Atualize primeiro as entradas `.in` e regenere ambos, na ordem de produção e desenvolvimento, com `uv pip compile --python-version 3.13 --universal --generate-hashes ARQUIVO.in -o ARQUIVO.txt`. O workflow testa o código em Linux e Windows e executa o teste PostgreSQL e o ciclo de migrations em Linux.

## Arquitetura e segurança

- `app/api/` recebe requisições e organiza rotas versionadas. `app/schemas/` define os contratos de resposta.
- `app/core/` concentra configuração, CORS, erros e observabilidade. Logs JSON registram método, rota declarada, status, duração e ID gerado pelo servidor. Falhas registram tipo e localização do erro. Corpos, parâmetros de URL e mensagens internas de exceção ficam fora desses logs. Use `--no-access-log` ao iniciar o Uvicorn, como nos exemplos.
- `app/db/` mantém a base declarativa, o pool no ciclo de vida da API e sessões fechadas ao final da requisição. As futuras operações de escrita devem delimitar a transação no serviço que as coordena.
- `app/models/` e `app/services/` reservam os pontos de extensão para persistência e regras de negócio. Endpoints futuros podem aplicar dependências de autorização por rota.
- Mantenha credenciais em variáveis do ambiente ou em um gestor de segredos. Use a configuração de CORS apenas para origens administrativas conhecidas. Conforme a LGPD, defina finalidade, acesso e retenção antes de gravar dados de clientes ou funcionários.

Para a V9.2, a sequência sugerida é modelar proprietários e funcionários, definir permissões RBAC e a trilha de auditoria, depois implementar autenticação com Argon2id, sessões revogáveis, cookies seguros e proteção CSRF. O fluxo de convites individuais via Resend pode usar tokens de uso único com expiração. Para catálogo e pedidos, armazene valores em centavos inteiros e grave o preço aplicado em cada item do pedido para preservar o histórico.
