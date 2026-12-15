"""Ciclo de vida das contas sintéticas do orquestrador de homologação."""

from contextlib import contextmanager
from secrets import token_urlsafe
from uuid import UUID, uuid4, uuid5

from app.core.access import hash_password
from app.schemas.access import UserCreate

ROLES = ("OWNER", "EMPLOYEE")
CREATED = "qa_user_created"
RETIRED = "qa_user_deactivated"


class QAAccountError(Exception):
    pass


class QAAccounts:
    """Opera somente sobre as duas identidades determinísticas do ensaio."""

    def __init__(self, db, run):
        self.db = db
        self.run = UUID(run)
        self.lock_key = int.from_bytes(self.run.bytes[:8], "big", signed=True)

    @contextmanager
    def exclusive(self):
        if not self.db.execute("SELECT pg_try_advisory_lock(%s::bigint)", (self.lock_key,)).fetchone()[0]:
            raise QAAccountError("Já existe uma suíte remota usando as contas deste ensaio.")
        try:
            yield
        finally:
            self.db.execute("SELECT pg_advisory_unlock(%s::bigint)", (self.lock_key,))

    def identity(self, role):
        return (
            uuid5(self.run, role),
            f"qa-{self.run.hex}-{role.lower()}@orbita.invalid",
            f"Homologação {role} {self.run.hex}",
        )

    def existing(self, role):
        user_id, email, name = self.identity(role)
        rows = self.db.execute(
            """
            SELECT u.id, u.email, u.name, u.role, u.active,
                   EXISTS (SELECT 1 FROM mission_control.admin_audit a
                           WHERE a.resource_id = u.id AND a.action = %s AND a.request_id = %s)
            FROM mission_control.admin_users u
            WHERE u.id = %s OR u.email = %s
            FOR UPDATE
            """,
            (CREATED, self.run.hex, user_id, email),
        ).fetchall()
        if not rows:
            return None
        if len(rows) != 1 or rows[0][:4] != (user_id, email, name, role) or rows[0][5] is not True:
            raise QAAccountError("Identidade QA em conflito ou sem prova de criação por este ensaio.")
        return rows[0]

    def audit(self, action, user_id):
        self.db.execute(
            """INSERT INTO mission_control.admin_audit (id, resource_id, request_id, action, success)
               VALUES (%s, %s, %s, %s, true)""",
            (uuid4(), user_id, self.run.hex, action),
        )

    def revoke(self, user_id):
        return self.db.execute(
            "DELETE FROM mission_control.admin_sessions WHERE user_id = %s", (user_id,),
        ).rowcount

    def provision(self, credentials):
        with self.db.transaction():
            existing = {role: self.existing(role) for role in ROLES}
            for role in ROLES:
                user_id, email, name = self.identity(role)
                password = token_urlsafe(36)
                account = UserCreate(name=name, email=email, role=role, password=password)
                encoded = hash_password(account.password)
                if existing[role]:
                    self.revoke(user_id)
                    self.db.execute(
                        """UPDATE mission_control.admin_users
                           SET active = true, password_hash = %s, password_changed_at = now(), updated_at = now()
                           WHERE id = %s""",
                        (encoded, user_id),
                    )
                    self.audit("qa_user_reactivated", user_id)
                else:
                    self.db.execute(
                        """INSERT INTO mission_control.admin_users (id, name, email, password_hash, role, active)
                           VALUES (%s, %s, %s, %s, %s, true)""",
                        (user_id, account.name, account.email, encoded, account.role),
                    )
                    self.audit(CREATED, user_id)
                credentials[role.lower()] = [email, password]

    def retire(self):
        count = revoked = 0
        with self.db.transaction():
            existing = [self.existing(role) for role in ROLES]
            for row in existing:
                if row is None:
                    continue
                user_id, _, _, _, active, _ = row
                revoked += self.revoke(user_id)
                if active:
                    self.db.execute(
                        "UPDATE mission_control.admin_users SET active = false, updated_at = now() WHERE id = %s",
                        (user_id,),
                    )
                    self.audit(RETIRED, user_id)
                count += 1
        return {"contas_inativas": count, "sessoes_revogadas_no_banco": revoked}
