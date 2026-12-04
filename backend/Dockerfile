FROM python:3.13-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --require-hashes -r requirements.txt \
    && useradd --create-home --uid 10001 mission_control
COPY --chown=mission_control:mission_control app app
COPY --chown=mission_control:mission_control alembic alembic
COPY --chown=mission_control:mission_control alembic.ini .

USER mission_control
EXPOSE 8010
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8010", "--no-access-log", "--no-proxy-headers"]
