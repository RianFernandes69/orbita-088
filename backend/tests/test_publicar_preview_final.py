from tools import publicar_preview_final as preview


def test_only_preview_pinned_and_secrets_not_in_arguments():
    args = preview.deployment_command(['vercel'], 'a' * 40, 'fixture', {'MISSION_CONTROL_DATABASE_URL': 'synthetic-secret'})
    assert '--environment=preview' in args
    assert '--prod' not in args and 'synthetic-secret' not in args
    assert 'MISSION_CONTROL_DATABASE_URL' in args
    assert 'githubCommitRef=qa/orbita-088-candidata-final' in args
    assert '--no-wait' in args
