"""Os testes da API usam um SQLite temporário e isolado."""

import os
import sys
import tempfile
from pathlib import Path

import pytest
from sqlalchemy import text


PASTA_API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PASTA_API))

_arquivo = Path(tempfile.mkdtemp()) / "fluvisense_teste.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_arquivo}"
os.environ["APP_ENV"] = "test"
os.environ["JWT_SECRET_KEY"] = "segredo-usado-apenas-nos-testes-automaticos-0123456789"

from fastapi.testclient import TestClient  # noqa: E402

from app.banco import Base, SessaoLocal, motor  # noqa: E402
from app.modelos import Usuario  # noqa: E402
from app.main import app  # noqa: E402
from app.seguranca import gerar_hash_senha  # noqa: E402


TABELAS = ["eventos_auditoria", "medicoes", "ocorrencias", "pontos_monitoramento", "rios", "usuarios"]
EMAIL_OPERADOR = "operador@teste.local"
SENHA_OPERADOR = "senha-de-teste-123"


Base.metadata.create_all(motor)


@pytest.fixture(autouse=True)
def limpar_tabelas():
    from app.servicos import limite_login

    limite_login.limpar()
    with motor.begin() as conexao:
        for tabela in TABELAS:
            conexao.execute(text(f"delete from {tabela}"))
    with SessaoLocal() as sessao:
        sessao.add(Usuario(nome="Operador Teste", email=EMAIL_OPERADOR, hash_senha=gerar_hash_senha(SENHA_OPERADOR)))
        sessao.commit()
    yield


@pytest.fixture
def cliente():
    return TestClient(app)


@pytest.fixture
def acesso(cliente):
    """Cabeçalho com o token do operador, para as rotas protegidas."""
    resposta = cliente.post("/api/autenticacao/login", json={"email": EMAIL_OPERADOR, "senha": SENHA_OPERADOR})
    assert resposta.status_code == 200, resposta.text
    return {"Authorization": f"Bearer {resposta.json()['token_acesso']}"}


@pytest.fixture
def rio(cliente, acesso):
    resposta = cliente.post("/api/rios", json={"nome": "Rio Cubatão do Sul"}, headers=acesso)
    assert resposta.status_code == 201, resposta.text
    return resposta.json()


def dados_ponto(rio_id: int, codigo: str = "PT-01", **extras) -> dict:
    dados = {
        "codigo": codigo,
        "nome": f"Ponto {codigo}",
        "rio_id": rio_id,
        "bairro": "Centro",
        "latitude": -27.645,
        "longitude": -48.67,
    }
    dados.update(extras)
    return dados


@pytest.fixture
def criar_ponto(cliente, acesso, rio):
    def _criar(codigo: str = "PT-01", **extras) -> dict:
        resposta = cliente.post("/api/pontos", json=dados_ponto(rio["id"], codigo, **extras), headers=acesso)
        assert resposta.status_code == 201, resposta.text
        return resposta.json()

    return _criar


@pytest.fixture
def ponto_com_criterios(criar_ponto):
    # Valores só para teste. Não são limiares hidrológicos de nenhum rio real.
    return criar_ponto(distancia_atencao_cm=200, distancia_alerta_cm=150, distancia_critica_cm=100)


def enviar(cliente, acesso, ponto_id: int, distancia: float, origem: str = "manual", medida_em: str | None = None):
    corpo = {"distancia_cm": distancia, "origem": origem}
    if medida_em:
        corpo["medida_em"] = medida_em
    resposta = cliente.post(f"/api/pontos/{ponto_id}/medicoes", json=corpo, headers=acesso)
    assert resposta.status_code == 201, resposta.text
    return resposta.json()
