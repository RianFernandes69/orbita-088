"""Publish the clean QA branch as a protected Preview; never promote or move aliases."""
import base64
import json
import os
from pathlib import Path
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import build_opener
from uuid import uuid4
import zipfile

from sqlalchemy.engine import URL
from tools import ensaiar_0013_local as staging
from tools import homologacao_v9812 as previous

BRANCH = 'qa/orbita-088-candidata-final'
SCOPE = 'rianfernandes69'
PROJECT = 'orbita088-mission-control'
AUTH_ORIGIN = 'https://orbita088-homologacao.vercel.app'


class CLIAPI:
    def __init__(self, cli):
        self.cli = cli
        self.team = None

    def api(self, path, **params):
        args = [*self.cli, 'api', path, '--scope', SCOPE, '--method', 'GET', '--raw']
        for key, value in params.items():
            args.extend(('--query', f'{key}={value}'))
        result = previous.invoke(args, data='')
        previous.check(result.returncode == 0, 'Consulta Vercel indisponível; confira login da CLI.')
        payload = json.loads(result.stdout)
        previous.check(isinstance(payload, dict), 'Resposta Vercel inesperada.')
        return payload


def checked_project(api):
    data = api.api(f'/v9/projects/{PROJECT}')
    link = data.get('link') or {}
    previous.check(data.get('name') == PROJECT and data.get('id', '').startswith('prj_')
                   and data.get('accountId') and data.get('rootDirectory') == 'backend'
                   and data.get('sourceFilesOutsideRootDirectory') is True
                   and f"{link.get('org')}/{link.get('repo')}".lower() == previous.REPO
                   and link.get('productionBranch') and link['productionBranch'] != BRANCH,
                   'Projeto, branch de produção ou raiz divergente.')
    previous.check((data.get('ssoProtection') or {}).get('deploymentType') in
                   {'preview', 'all', 'prod_deployment_urls_and_all_previews'},
                   'Proteção de Preview não comprovada.')
    api.team = data['accountId']
    project = data['id']
    entries = previous.preview_env(api, project)
    previous.verify_preview_env_scope(entries, BRANCH)
    return data


def runtime_values(password, ca):
    local_url = staging.remote_url(staging.RUNTIME, password, ca)
    with staging.connect(local_url) as db:
        previous.check(db.pgconn.ssl_in_use and db.execute('SELECT current_user, current_database()').fetchone() ==
                       (staging.RUNTIME, 'postgres'), 'Identidade ou TLS do runtime divergentes.')
        previous.check(db.execute("SELECT has_schema_privilege(current_user,'mission_control','USAGE') AND NOT has_schema_privilege(current_user,'mission_control','CREATE') AND has_table_privilege(current_user,'mission_control.admin_employee_invitations','SELECT') AND has_table_privilege(current_user,'mission_control.admin_employee_invitations','INSERT') AND has_table_privilege(current_user,'mission_control.admin_employee_invitations','UPDATE')").fetchone() == (True,), 'Grants do runtime divergentes.')
        db.execute('SELECT expires_at FROM mission_control.admin_employee_invitations LIMIT 0')
    url = URL.create('postgresql+psycopg', username=f'{staging.RUNTIME}.{staging.PROJECT}', password=password,
                     host=staging.POOL, port=5432, database='postgres', query={'sslmode': 'verify-full'})
    return {'MISSION_CONTROL_' + key: value for key, value in {
        'DATABASE_URL': url.render_as_string(hide_password=False),
        'DATABASE_CA_PEM_BASE64': base64.b64encode(ca.read_bytes()).decode('ascii'),
        'DATABASE_SCHEMA': 'mission_control', 'DATABASE_POOL_SIZE': '1', 'DATABASE_MAX_OVERFLOW': '1',
        'AUTH_SECURE_COOKIE': 'true', 'CORS_ORIGINS': '[]', 'PUBLIC_CATALOG_ENABLED': 'true',
        'AUTH_ORIGIN': AUTH_ORIGIN, 'DOCS_ENABLED': 'false',
    }.items()}


def package(directory, sha, project):
    folder = directory / 'rc'
    archive = directory / 'rc.zip'
    files = {}
    for row in previous.git('ls-tree', '-rlz', sha).rstrip('\0').split('\0'):
        info, name = row.split('\t', 1)
        mode, kind, oid, _ = info.split()
        previous.check(mode == '100644' and kind == 'blob', 'Tipo de arquivo inesperado.')
        files[name] = oid
    previous.git('archive', '--format=zip', '--output', str(archive), sha)
    with zipfile.ZipFile(archive) as bundle:
        previous.check(bundle.comment == sha.encode(), 'Arquivo de outra revisão.')
        bundle.extractall(folder)
    previous.verify_package(folder, files)
    for path in ('vercel.json', 'backend/vercel.json'):
        config = json.loads((folder / path).read_text(encoding='utf-8'))
        previous.check(config['git']['deploymentEnabled'].get('qa/**') is False, 'Bloqueio de publicação automática ausente.')
    linked = folder / '.vercel'
    linked.mkdir()
    (linked / 'project.json').write_text(json.dumps({'orgId': project['accountId'], 'projectId': project['id'], 'projectName': PROJECT}), encoding='utf-8')
    return folder


def deployment_command(cli, sha, marker, values):
    args = [*cli, 'deploy', '--environment=preview', '--scope', SCOPE, '--non-interactive', '--no-wait', '--json',
            '--meta', 'githubDeployment=1', '--meta', f'githubCommitRef={BRANCH}', '--meta', f'githubCommitSha={sha}',
            '--meta', f'orbitaRun={marker}', '--meta', 'orbitaEnv=pinned-preview-v1']
    for key in sorted(values):
        args.extend(('--env', key))
    return args


def check_protection(url):
    try:
        with build_opener(previous.NoRedirect()).open(url + '/api/v1/health/ready', timeout=20):
            raise previous.Blocked('Preview acessível anonimamente; interrompido.')
    except HTTPError as error:
        previous.check(error.code == 401 or (error.code in (302, 303, 307, 308) and
            urlsplit(error.headers.get('Location', '')).hostname in {'vercel.com', 'www.vercel.com'}),
            'Proteção anônima não comprovada.')


def run():
    previous.check(os.name == 'nt' and sys.stdin.isatty(), 'Execute no PowerShell local.')
    previous.check(previous.git('branch', '--show-current') == BRANCH and not previous.git('status', '--porcelain'), 'Use a branch QA limpa.')
    sha = previous.git('rev-parse', 'HEAD')
    previous.check(sha == previous.git('rev-parse', f'origin/{BRANCH}'), 'Sincronize a branch QA.')
    previous.check(not any(k.upper().startswith(('PG', 'MISSION_CONTROL_', 'ORB_TRANSFER_')) for k in os.environ), 'Use terminal sem variáveis herdadas.')
    cli = previous.cli_for_vercel()
    api = CLIAPI(cli)
    project = checked_project(api)
    ca = Path.home() / 'Downloads' / 'prod-ca-2021 (2).crt'
    previous.check(ca.is_file(), 'Certificado CA do staging ausente.')
    password = staging.secret_prompt('Senha da runtime sucessora do staging (entrada oculta): ')
    previous.check(bool(password), 'Senha não informada.')
    values = runtime_values(password, ca)
    print('RUNTIME_TLS=APROVADO. Publicando somente Preview protegido da branch QA.', flush=True)
    marker = uuid4().hex
    with tempfile.TemporaryDirectory(prefix='o8-') as root:
        folder = package(Path(root), sha, project)
        result = previous.invoke(deployment_command(cli, sha, marker, values), cwd=folder,
                                 env={**os.environ, **values}, data='', timeout=600)
        urls = previous.deploy_output(result.stdout)['urls']
        if urls:
            print('PREVIEW_CANDIDATO=' + ' '.join(urls), flush=True)
        print('ID_ENSAIO=' + marker, flush=True)
        previous.check(result.returncode == 0 and len(urls) == 1, 'Upload não confirmado; confira deployments pelo ID do ensaio antes de repetir.')
        url = urls[0]
        for attempt in range(60):
            data = api.api(f'/v13/deployments/{urlsplit(url).hostname}')
            state = data.get('readyState')
            previous.check(state not in {'ERROR', 'CANCELED', 'BLOCKED'}, 'Build interrompido; confira logs do Preview.')
            if state == 'READY':
                break
            if attempt % 6 == 0:
                print('Aguardando build do Preview...', flush=True)
            time.sleep(5)
        else:
            raise previous.Blocked('Build ainda pendente; não repita o deploy.')
        previous.verify_deployment(api, url, project['id'], sha=sha, pinned_run=marker, branch=BRANCH)
        check_protection(url)
        print('PREVIEW_PROTEGIDO=APROVADO; SHA=' + sha, flush=True)
        print('Readiness autenticado pendente; não foi criado token de bypass.', flush=True)
        print('CARDAPIO=' + url + '/homologacao/', flush=True)
        print('MISSION_CONTROL=' + url + '/mission-control/login', flush=True)
        print('Origem de login prevista: ' + AUTH_ORIGIN + ' (alias ainda não transferido).', flush=True)


if __name__ == '__main__':
    try:
        run()
    except previous.Blocked as exc:
        print('Preview interrompido: ' + str(exc), file=sys.stderr)
        sys.exit(1)
    except (Exception, SystemExit) as exc:
        print('Preview interrompido: ' + type(exc).__name__ + '. Não envie credenciais nem reexecute se houve upload.', file=sys.stderr)
        sys.exit(1)
