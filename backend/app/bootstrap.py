import sys
from getpass import getpass
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.access import hash_password
from app.core.config import Settings
from app.core.diagnostics import safe_traceback
from app.db.session import build_engine
from app.models.access import User
from app.schemas.access import UserCreate
from app.services.access import audit, lock_administration


class OwnerExists(Exception):
    pass


# INSTALAÇÃO INICIAL


def create_initial_owner(db: Session, payload: UserCreate) -> UUID:
    lock_administration(db)
    if db.scalar(select(User.id).where(User.role == "OWNER").limit(1)) is not None:
        raise OwnerExists
    user = User(
        name=payload.name,
        email=payload.email,
        role="OWNER",
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    audit(db, "owner_bootstrap", None, resource=user.id)
    identity = user.id
    db.commit()
    return identity


def main() -> None:
    if not sys.stdin.isatty():
        raise SystemExit("Execute o bootstrap em um terminal interativo.")
    try:
        engine = build_engine(Settings())
        if engine is None:
            raise SystemExit("Configure a conexão do banco antes do bootstrap.")
        try:
            name = input("Nome: ")
            email = input("E-mail: ")
            password = getpass("Senha: ")
            if password != getpass("Confirme a senha: "):
                raise SystemExit("As senhas precisam coincidir.")
            payload = UserCreate(name=name, email=email, password=password)
            with Session(engine) as db:
                create_initial_owner(db, payload)
        finally:
            engine.dispose()
    except OwnerExists:
        raise SystemExit("O proprietário inicial já foi criado.") from None
    except ValidationError:
        raise SystemExit(
            "Informe nome, e-mail válido e senha entre 12 e 256 caracteres."
        ) from None
    except Exception as exc:
        raise SystemExit(safe_traceback(exc)) from None
    print("Proprietário criado.")


if __name__ == "__main__":
    main()
