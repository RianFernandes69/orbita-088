from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pytest

from tools import homologacao_rotation as rotation


def test_owner_rotation_revokes_sessions_and_can_resume(monkeypatch):
    db = MagicMock()
    user = uuid4()
    db.execute.return_value.fetchone.return_value = (user, "hash-original")
    monkeypatch.setattr(rotation, "verifies", lambda stored, entered: stored == "hash-original" and entered == "senha-original")
    monkeypatch.setattr(rotation, "hash_password", Mock(return_value="hash-novo"))
    assert rotation.rotate_owner(db, "owner@example.test", "senha-original", "senha-nova-123") == (str(user), "owner@example.test")
    statements = db.execute.call_args_list
    assert "DELETE FROM mission_control.admin_sessions" in statements[2].args[0]
    assert "senha-nova-123" not in repr(statements)
    db.reset_mock()
    monkeypatch.setattr(rotation, "verifies", lambda stored, entered: entered == "senha-nova-123")
    rotation.rotate_owner(db, "owner@example.test", "senha-original", "senha-nova-123")
    db.execute.assert_called_once()


def test_runtime_retirement_stops_if_old_role_is_still_in_use():
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = (True,)
    with pytest.raises(rotation.RotationError, match="sessões abertas"):
        rotation.retire_runtime(db, "mission_control_runtime")
    assert not any("ALTER" in str(call.args[0]) for call in db.execute.call_args_list)
