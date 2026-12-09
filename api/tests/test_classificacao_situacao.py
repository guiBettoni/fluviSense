from datetime import datetime, timedelta, timezone

from conftest import enviar

from app.banco import SessaoLocal
from app.modelos import PontoMonitoramento
from app.servicos.medicoes import estado_do_ponto


def obter_estado(ponto_id: int, agora: datetime) -> dict:
    with SessaoLocal() as sessao:
        ponto = sessao.get(PontoMonitoramento, ponto_id)
        return estado_do_ponto(sessao, ponto, agora=agora)


def test_prazo_padrao_de_15_minutos_marca_leitura_expirada(cliente, acesso, criar_ponto):
    ponto = criar_ponto("PT-EXP")
    agora = datetime.now(timezone.utc).replace(microsecond=0)
    medida_em = (agora - timedelta(minutes=15, seconds=1)).isoformat()
    enviar(cliente, acesso, ponto["id"], 250, medida_em=medida_em)

    estado = obter_estado(ponto["id"], agora)

    assert ponto["minutos_para_desatualizar"] == 15
    assert estado["situacao"] == "desatualizado"
    assert estado["desatualizado"] is True


def test_prazo_de_atualidade_continua_configuravel_por_ponto(cliente, acesso, criar_ponto):
    ponto = criar_ponto("PT-CFG", minutos_para_desatualizar=30)
    agora = datetime.now(timezone.utc).replace(microsecond=0)
    medida_em = (agora - timedelta(minutes=20)).isoformat()
    enviar(cliente, acesso, ponto["id"], 250, medida_em=medida_em)

    estado = obter_estado(ponto["id"], agora)

    assert estado["situacao"] == "verde"
    assert estado["desatualizado"] is False


def test_ponto_sem_cotas_permanece_normal(cliente, acesso, criar_ponto):
    ponto = criar_ponto("PT-SEM-COTA")
    agora = datetime.now(timezone.utc).replace(microsecond=0)
    enviar(cliente, acesso, ponto["id"], 250, medida_em=(agora - timedelta(minutes=1)).isoformat())
    enviar(cliente, acesso, ponto["id"], 100, medida_em=agora.isoformat())

    estado = obter_estado(ponto["id"], agora)

    assert estado["situacao"] == "verde"
    assert estado["classificacao"] == "verde"
    assert estado["taxa_subida_cm_h"] > 15


def test_subida_rapida_eleva_um_nivel_usando_as_duas_leituras_recentes(cliente, acesso, ponto_com_criterios):
    ponto_id = ponto_com_criterios["id"]
    agora = datetime.now(timezone.utc).replace(microsecond=0)
    enviar(cliente, acesso, ponto_id, 250, medida_em=(agora - timedelta(hours=1)).isoformat())
    enviar(cliente, acesso, ponto_id, 230, medida_em=agora.isoformat())

    estado = obter_estado(ponto_id, agora)

    assert estado["taxa_subida_cm_h"] == 20
    assert estado["classificacao"] == "amarelo"
    assert estado["situacao"] == "amarelo"


def test_subida_abaixo_de_15_cm_h_nao_eleva_a_classificacao(cliente, acesso, ponto_com_criterios):
    ponto_id = ponto_com_criterios["id"]
    agora = datetime.now(timezone.utc).replace(microsecond=0)
    enviar(cliente, acesso, ponto_id, 250, medida_em=(agora - timedelta(hours=1)).isoformat())
    enviar(cliente, acesso, ponto_id, 235.1, medida_em=agora.isoformat())

    estado = obter_estado(ponto_id, agora)

    assert estado["taxa_subida_cm_h"] < 15
    assert estado["situacao"] == "verde"
