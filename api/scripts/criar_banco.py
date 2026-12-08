"""Cria o banco local indicado por DATABASE_URL, sem apagar bancos existentes."""

import getpass
import os
import sys
from pathlib import Path

import psycopg2
from dotenv import load_dotenv
from psycopg2 import sql
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


PASTA_API = Path(__file__).resolve().parents[1]
load_dotenv(PASTA_API / ".env")


def preparar_conexao_local(database_url: str):
    if database_url.startswith("postgres://"):
        database_url = database_url.replace("postgres://", "postgresql://", 1)

    try:
        url = make_url(database_url)
    except ArgumentError:
        raise SystemExit("DATABASE_URL inválida. Confira api/.env.") from None

    if not url.drivername.startswith("postgresql"):
        raise SystemExit("DATABASE_URL precisa apontar para PostgreSQL.")

    nome_banco = url.database
    if not nome_banco or nome_banco == "postgres":
        raise SystemExit("DATABASE_URL deve indicar o banco da aplicação, por exemplo fluvisense.")

    host = (url.host or "localhost").lower()
    if host not in {"localhost", "127.0.0.1", "::1"}:
        raise SystemExit("Este script só cria bancos em um PostgreSQL local.")

    if not url.username:
        raise SystemExit("DATABASE_URL precisa informar o usuário da aplicação.")

    return url, nome_banco


def criar_banco(database_url: str, usuario_admin: str, senha_admin: str) -> None:
    url, nome_banco = preparar_conexao_local(database_url)
    try:
        conexao = psycopg2.connect(
            dbname="postgres",
            user=usuario_admin,
            password=senha_admin,
            host=url.host or "localhost",
            port=url.port or 5432,
            connect_timeout=5,
        )
    except UnicodeDecodeError:
        raise SystemExit(
            "O PostgreSQL não aceitou a conexão administrativa ou retornou uma mensagem "
            "em codificação incompatível. Confira o usuário e a senha administrativos; "
            "nenhum banco foi criado."
        ) from None
    except psycopg2.OperationalError as erro:
        raise SystemExit(f"Não foi possível conectar ao PostgreSQL local: {erro}") from None

    try:
        conexao.autocommit = True
        with conexao.cursor() as cursor:
            cursor.execute("select rolcanlogin from pg_roles where rolname = %s", (url.username,))
            papel = cursor.fetchone()
            if papel is None:
                if url.password is None:
                    raise SystemExit(
                        "DATABASE_URL precisa incluir a senha da aplicação para criar o usuário local."
                    )
                cursor.execute(
                    sql.SQL("create role {} with login password {}").format(
                        sql.Identifier(url.username),
                        sql.Literal(url.password),
                    )
                )
                print(f"Usuário local {url.username} criado.")
            elif not papel[0]:
                raise SystemExit(
                    f"O usuário {url.username} já existe, mas não pode fazer login. "
                    "Ele não foi alterado."
                )

            cursor.execute("select 1 from pg_database where datname = %s", (nome_banco,))
            if cursor.fetchone():
                print(f"O banco {nome_banco} já existe; ele não foi modificado.")
                return

            cursor.execute(
                sql.SQL("create database {} owner {}").format(
                    sql.Identifier(nome_banco),
                    sql.Identifier(url.username),
                )
            )
            print(f"Banco {nome_banco} criado.")
    except psycopg2.errors.InsufficientPrivilege:
        raise SystemExit(
            "O usuário administrativo precisa das permissões CREATEROLE e CREATEDB. "
            "Nenhum banco existente foi alterado."
        ) from None
    finally:
        conexao.close()


def executar() -> None:
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        raise SystemExit("DATABASE_URL não configurada. Preencha api/.env antes de criar o banco.")
    usuario_admin = input("Usuário administrador do PostgreSQL [postgres]: ").strip() or "postgres"
    senha_admin = getpass.getpass("Senha administrativa do PostgreSQL: ")
    criar_banco(database_url, usuario_admin, senha_admin)


if __name__ == "__main__":
    executar()
