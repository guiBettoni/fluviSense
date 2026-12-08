import pytest
from conftest import enviar

from app.servicos import limite_login
from scripts.criar_banco import criar_banco, preparar_conexao_local


def test_login_aceita_credencial_correta_e_recusa_senha_errada(cliente):
    certo = cliente.post(
        "/api/autenticacao/login",
        json={"email": "OPERADOR@teste.local", "senha": "senha-de-teste-123"},
    )
    errado = cliente.post(
        "/api/autenticacao/login",
        json={"email": "OPERADOR@teste.local", "senha": "incorreta"},
    )

    assert certo.status_code == 200
    assert errado.status_code == 401


def test_login_bloqueia_apos_cinco_senhas_erradas(cliente, monkeypatch):
    relogio = [1000.0]
    monkeypatch.setattr(limite_login, "_agora", lambda: relogio[0])

    for _ in range(5):
        resposta = cliente.post(
            "/api/autenticacao/login",
            json={"email": "operador@teste.local", "senha": "incorreta"},
        )
        assert resposta.status_code == 401

    bloqueado = cliente.post(
        "/api/autenticacao/login",
        json={"email": "operador@teste.local", "senha": "senha-de-teste-123"},
    )

    assert bloqueado.status_code == 429
    assert "Tente de novo em 15 minutos" in bloqueado.json()["detalhe"]


def test_rota_do_operador_exige_login(cliente):
    assert cliente.get("/api/pontos").status_code == 401


def test_medicao_fica_registrada_com_valor_e_unidade(cliente, acesso, ponto_com_criterios):
    medicao = enviar(cliente, acesso, ponto_com_criterios["id"], 180)

    assert medicao["distancia_cm"] == 180
    assert medicao["unidade"] == "cm"
    assert medicao["validade"] == "valida"


def test_medicao_invalida_nao_altera_situacao_atual(cliente, acesso, criar_ponto):
    ponto = criar_ponto("PT-INV", distancia_minima_valida_cm=20, distancia_maxima_valida_cm=500)
    enviar(cliente, acesso, ponto["id"], 300)
    invalida = enviar(cliente, acesso, ponto["id"], 0)

    estado = cliente.get(f"/api/pontos/{ponto['id']}", headers=acesso).json()["estado_real"]
    assert invalida["validade"] == "invalida"
    assert estado["distancia_cm"] == 300


def test_simulacao_nao_altera_mapa_com_dados_reais(cliente, acesso, ponto_com_criterios):
    ponto_id = ponto_com_criterios["id"]
    enviar(cliente, acesso, ponto_id, 280)
    cliente.post(
        f"/api/pontos/{ponto_id}/simulacoes",
        json={
            "cenario": "subida",
            "distancia_inicial_cm": 280,
            "variacao_cm": 200,
            "quantidade": 6,
            "intervalo_minutos": 1,
        },
        headers=acesso,
    )

    estado_publico = cliente.get("/api/publico/pontos").json()[0]["estado"]
    assert estado_publico["distancia_cm"] == 280
    assert estado_publico["situacao"] == "verde"


def test_ponto_com_medicao_real_nao_pode_ser_excluido(cliente, acesso, criar_ponto):
    ponto = criar_ponto("PT-H")
    enviar(cliente, acesso, ponto["id"], 250)

    resposta = cliente.delete(f"/api/pontos/{ponto['id']}/definitivo", headers=acesso)
    historico = cliente.get(f"/api/pontos/{ponto['id']}/medicoes", headers=acesso).json()

    assert resposta.status_code == 409
    assert len(historico) == 1


def test_script_recusa_banco_postgresql_remoto():
    with pytest.raises(SystemExit, match="PostgreSQL local"):
        preparar_conexao_local("postgresql://usuario:senha@db.exemplo.com:5432/fluvisense")


class CursorSimulado:
    def __init__(self):
        self.comandos = []
        self.resultado = None

    def __enter__(self):
        return self

    def __exit__(self, tipo, valor, traceback):
        return False

    def execute(self, comando, parametros=None):
        self.comandos.append(comando)
        if "pg_roles" in comando:
            self.resultado = (True,)
        elif "pg_database" in comando:
            self.resultado = (1,)

    def fetchone(self):
        return self.resultado


class ConexaoSimulada:
    def __init__(self):
        self.autocommit = False
        self.cursor_simulado = CursorSimulado()
        self.fechada = False

    def cursor(self):
        return self.cursor_simulado

    def close(self):
        self.fechada = True


def test_script_nao_altera_banco_que_ja_existe(monkeypatch, capsys):
    conexao = ConexaoSimulada()
    monkeypatch.setattr("scripts.criar_banco.psycopg2.connect", lambda **kwargs: conexao)

    criar_banco("postgresql://usuario:senha@localhost:5432/fluvisense", "postgres", "admin")

    assert len(conexao.cursor_simulado.comandos) == 2
    assert conexao.fechada
    assert "já existe" in capsys.readouterr().out
