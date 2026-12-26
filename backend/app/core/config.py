from pathlib import Path
from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

from app.core.database_ca import decode_database_ca

# CONFIGURAÇÕES


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="MISSION_CONTROL_",
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
        hide_input_in_errors=True,
    )

    database_url: SecretStr | None = None
    migration_database_url: SecretStr | None = None
    database_ca_pem_base64: SecretStr | None = None
    database_schema: str | None = Field(default=None, pattern=r"^[a-z][a-z0-9_]{0,62}$")
    database_pool_size: int = Field(default=5, ge=1, le=50)
    database_max_overflow: int = Field(default=10, ge=0, le=50)
    database_prepare_statements: bool = True
    cors_origins: list[str] = []
    docs_enabled: bool = False
    public_catalog_enabled: bool = False
    public_orders_enabled: bool = False
    public_orders_test_mode: bool = True
    auth_origin: str | None = None
    auth_secure_cookie: bool = True
    mfa_key: SecretStr | None = None
    performance_sample_percent: int = Field(default=0, ge=0, le=100)

    @field_validator("mfa_key")
    @classmethod
    def validate_mfa_key(cls, value: SecretStr | None) -> SecretStr | None:
        if value is not None:
            try:
                Fernet(value.get_secret_value().encode("ascii"))
            except (UnicodeError, ValueError):
                raise ValueError("Configure uma chave Fernet válida para MFA.") from None
        return value

    @field_validator("database_url", "migration_database_url")
    @classmethod
    def validate_database_url(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return value
        try:
            url = make_url(value.get_secret_value())
        except (ArgumentError, ValueError):
            raise ValueError("Use uma URL postgresql+psycopg válida.") from None
        if url.drivername != "postgresql+psycopg" or not url.database:
            raise ValueError("Informe o driver postgresql+psycopg e o nome do banco.")
        if not url.host or any(key in url.query for key in ("host", "hostaddr", "service")):
            raise ValueError("Informe o host do PostgreSQL na URL, sem redirecionadores.")
        if url.host not in {"localhost", "127.0.0.1", "::1"} and url.query.get(
            "sslmode"
        ) != "verify-full":
            raise ValueError("Conexões remotas exigem sslmode=verify-full.")
        host = url.host.lower().rstrip(".")
        if host.endswith((".pooler.supabase.com", ".supabase.co")) and url.port == 6543:
            raise ValueError("Use conexão direta ou Supavisor em modo sessão na porta 5432.")
        return value

    @field_validator("database_ca_pem_base64")
    @classmethod
    def validate_database_ca(cls, value: SecretStr | None) -> SecretStr | None:
        if value is not None:
            decode_database_ca(value.get_secret_value())
        return value

    @model_validator(mode="after")
    def require_verified_tls_for_ca(self):
        if self.database_ca_pem_base64 is None:
            return self
        if self.database_url is None:
            raise ValueError("A CA do runtime exige MISSION_CONTROL_DATABASE_URL.")
        url = make_url(self.database_url.get_secret_value())
        if url.query.get("sslmode") != "verify-full" or "sslrootcert" in url.query:
            raise ValueError("A CA do runtime exige sslmode=verify-full e URL sem sslrootcert.")
        return self

    @field_validator("auth_origin")
    @classmethod
    def validate_auth_origin(cls, value: str | None) -> str | None:
        if value is not None:
            cls.validate_cors_origins([value])
        return value

    @field_validator("cors_origins")
    @classmethod
    def validate_cors_origins(cls, values: list[str]) -> list[str]:
        for value in values:
            origin = urlsplit(value)
            if (
                origin.scheme not in {"http", "https"}
                or not origin.hostname
                or origin.username is not None
                or "*" in value
                or any(char.isspace() for char in value)
                or value != f"{origin.scheme}://{origin.netloc}"
            ):
                raise ValueError(
                    "Informe origens HTTP(S) explícitas, sem caminho ou barra final."
                )
            # A leitura da porta valida a sintaxe e o intervalo.
            _ = origin.port
        return values

    @model_validator(mode="after")
    def require_https_for_auth(self):
        if self.auth_origin is None:
            return self
        origin = urlsplit(self.auth_origin)
        if origin.hostname not in {"localhost", "127.0.0.1", "::1"} and (
            not self.auth_secure_cookie or origin.scheme != "https"
        ):
            raise ValueError(
                "Autenticação fora de loopback exige HTTPS e cookie Secure."
            )
        return self
