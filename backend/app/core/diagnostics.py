from collections.abc import Iterator
from traceback import walk_tb

# DIAGNÓSTICO SEM DADOS DE ENTRADA


def exception_chain(exc: BaseException) -> Iterator[BaseException]:
    seen = set()
    while exc is not None and id(exc) not in seen:
        seen.add(id(exc))
        yield exc
        exc = exc.__cause__ or (None if exc.__suppress_context__ else exc.__context__)


def safe_traceback(exc: BaseException) -> str:
    lines = []
    for index, cause in enumerate(exception_chain(exc)):
        label = "Falha" if index == 0 else "Causa"
        lines.append(f"{label}: {type(cause).__module__}.{type(cause).__qualname__}")
        for frame, line in walk_tb(cause.__traceback__):
            lines.append(
                f"  {frame.f_code.co_filename}:{line} em {frame.f_code.co_name}"
            )
        # Apenas categorias fixas. A mensagem do driver pode conter a conexão.
        if type(cause).__module__.startswith(("psycopg.", "psycopg", "sqlalchemy.")):
            message = str(cause).lower()
            for marker, reason in (
                ("timeout", "Tempo limite ao conectar ou executar a consulta."),
                ("connection refused", "Conexão recusada pelo servidor."),
                ("password authentication failed", "Autenticação do banco recusada."),
            ):
                if marker in message:
                    lines.append(f"  {reason}")
                    break
    return "\n".join(lines)
