import { atualizarRiscoMeteorologico } from './estado.js?v=20261209-1';
import { escaparHtml, NOMES_SITUACAO } from './formatacao.js?v=20261209-1';

const ENDERECO = 'https://api.open-meteo.com/v1/forecast?latitude=-27.6455&longitude=-48.6697&current=temperature_2m%2Capparent_temperature%2Cwind_speed_10m%2Cwind_direction_10m&hourly=precipitation%2Cprecipitation_probability%2Cwind_gusts_10m&daily=temperature_2m_min%2Ctemperature_2m_max&forecast_days=2&timezone=America%2FSao_Paulo&timeformat=unixtime&wind_speed_unit=kmh';
const HORA_SEGUNDOS = 60 * 60;
const MEIA_HORA_MS = 30 * 60 * 1000;
const TENTATIVA_INTERVALO_MS = 5 * 60 * 1000;
const CODIGO_IBGE_PALHOCA = '4211900';
const ENDERECO_ALERTAS_INMET = 'https://radarmeteorologico.com.br/api/v1/alertas?uf=SC';
const INTERVALO_ALERTAS_MS = 10 * 60 * 1000;
const URL_FONTE_ALERTAS = 'https://radarmeteorologico.com.br/api-publica';
const URL_INMET = 'https://alertas2.inmet.gov.br/';

/**
 * @typedef {Object} RealRain24h
 * @property {number} mm
 * @property {string} stationName
 * @property {string} updatedAt
 */

let ultimaAtualizacao = 0;
let ultimaTentativa = 0;
let requisicaoAtual = null;
let ultimasCondicoes = null;
let chuvaRealAtual = null;
let alertasInmetAtualizados = 0;
let requisicaoAlertasInmet = null;

/**
 * @param {boolean} [forcar=false]
 * @param {{realRain24h?: RealRain24h | null}} [opcoes]
 * @returns {Promise<void>}
 */
export function carregarClima(forcar = false, opcoes = {}) {
  const conteudos = ['clima-conteudo-inicio', 'clima-conteudo']
    .map(id => document.getElementById(id))
    .filter(Boolean);
  if (!conteudos.length) return Promise.resolve();

  carregarAlertasInmet();

  chuvaRealAtual = validarChuvaReal(opcoes?.realRain24h);
  const agora = Date.now();
  if (requisicaoAtual) {
    if (ultimasCondicoes) renderizarConteudos(conteudos, ultimasCondicoes);
    return requisicaoAtual;
  }
  if (!forcar && ultimaAtualizacao && agora - ultimaAtualizacao < MEIA_HORA_MS) {
    if (ultimasCondicoes) renderizarConteudos(conteudos, ultimasCondicoes);
    return Promise.resolve();
  }
  if (!forcar && !ultimaAtualizacao && ultimaTentativa && agora - ultimaTentativa < TENTATIVA_INTERVALO_MS) {
    return Promise.resolve();
  }

  ultimaTentativa = agora;
  conteudos.forEach(conteudo => {
    conteudo.setAttribute('aria-busy', 'true');
    conteudo.innerHTML = '<p class="texto-apagado">Carregando previsão e condições atuais...</p>';
  });
  requisicaoAtual = buscarCondicoes(conteudos).finally(() => {
    conteudos.forEach(conteudo => conteudo.setAttribute('aria-busy', 'false'));
    requisicaoAtual = null;
  });
  return requisicaoAtual;
}

function carregarAlertasInmet() {
  if (requisicaoAlertasInmet) return requisicaoAlertasInmet;
  if (Date.now() - alertasInmetAtualizados < INTERVALO_ALERTAS_MS) return Promise.resolve();

  requisicaoAlertasInmet = buscarAlertasInmet().finally(() => {
    requisicaoAlertasInmet = null;
  });
  return requisicaoAlertasInmet;
}

async function buscarAlertasInmet() {
  const banners = ['banner-alerta-inmet-inicio', 'banner-alerta-inmet-painel']
    .map(id => document.getElementById(id))
    .filter(Boolean);
  if (!banners.length) return;

  try {
    const resposta = await fetch(ENDERECO_ALERTAS_INMET);
    if (!resposta.ok) throw new Error(`Radar Meteorológico respondeu com HTTP ${resposta.status}.`);
    const dados = await resposta.json();
    if (!Array.isArray(dados?.alertas)) throw new Error('A resposta de alertas veio incompleta.');

    const alertas = dados.alertas
      .filter(alerta => Array.isArray(alerta.geocodes)
        && alerta.geocodes.some(codigo => String(codigo) === CODIGO_IBGE_PALHOCA))
      .sort((a, b) => Number(b.nivel || 0) - Number(a.nivel || 0));
    banners.forEach(banner => renderizarAlertasInmet(banner, alertas, dados.atualizado_em));
    alertasInmetAtualizados = Date.now();
  } catch (erro) {
    console.error('Não foi possível carregar os avisos do INMET.', erro);
    alertasInmetAtualizados = Date.now();
    banners.forEach(banner => {
      banner.replaceChildren();
      banner.hidden = true;
    });
  }
}

function renderizarAlertasInmet(banner, alertas, atualizadoEm) {
  banner.replaceChildren();
  banner.hidden = alertas.length === 0;
  if (!alertas.length) return;

  banner.setAttribute('aria-label', `${alertas.length} aviso(s) meteorológico(s) para Palhoça`);
  banner.append(criarCartaoAlerta(alertas[0], false, atualizadoEm));
  const secundarias = alertas.slice(1);
  if (secundarias.length) {
    const detalhes = document.createElement('details');
    detalhes.className = 'alerta-inmet-secundarios';
    const resumo = document.createElement('summary');
    const textoResumo = document.createElement('span');
    textoResumo.className = 'alerta-inmet-resumo';
    textoResumo.textContent = `Ver outros avisos (${secundarias.length}) — ${resumirAlertas(secundarias)}`;
    resumo.append(textoResumo);
    detalhes.append(resumo);
    const lista = document.createElement('div');
    lista.className = 'alerta-inmet-lista';
    secundarias.forEach(alerta => lista.append(criarCartaoAlerta(alerta, true)));
    detalhes.append(lista);
    banner.append(detalhes);
  }
}

function resumirAlertas(alertas) {
  const datasPorEvento = new Map();
  alertas.forEach(alerta => {
    const evento = alerta.evento || 'Aviso meteorológico';
    const data = converterHorarioAlerta(alerta.inicio);
    const dia = data
      ? data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
      : 'data não informada';
    if (!datasPorEvento.has(evento)) datasPorEvento.set(evento, []);
    const datas = datasPorEvento.get(evento);
    if (!datas.includes(dia)) datas.push(dia);
  });
  return [...datasPorEvento]
    .map(([evento, datas]) => `${evento} (${datas.join(', ')})`)
    .join(' · ');
}

function criarCartaoAlerta(alerta, compacto, atualizadoEm = null) {
  const nivel = Math.min(3, Math.max(1, Number(alerta.nivel) || 1));
  const cartao = document.createElement(compacto ? 'article' : 'section');
  cartao.className = compacto
    ? `alerta-inmet-mini alerta-inmet-mini--nivel-${nivel}`
    : `alerta-inmet alerta-inmet--nivel-${nivel}`;

  const cabecalho = document.createElement('div');
  cabecalho.className = 'alerta-inmet-cabecalho';
  const grupoTitulo = document.createElement('div');
  grupoTitulo.className = 'alerta-inmet-titulo';
  const titulo = document.createElement(compacto ? 'strong' : 'h3');
  titulo.textContent = alerta.evento || 'Condição meteorológica';
  grupoTitulo.append(titulo);
  if (!compacto) {
    const selo = document.createElement('span');
    selo.className = 'alerta-inmet-selo';
    const textoSelo = document.createElement('span');
    textoSelo.textContent = alerta.severidade || 'Atenção';
    selo.append(textoSelo);
    grupoTitulo.append(selo);
  }
  cabecalho.append(grupoTitulo);

  const validade = document.createElement(compacto ? 'small' : 'span');
  validade.className = 'alerta-inmet-validade';
  validade.textContent = formatarValidadeAlerta(alerta.inicio, alerta.fim);
  cabecalho.append(validade);
  cartao.append(cabecalho);

  const riscos = Array.isArray(alerta.riscos) ? alerta.riscos.join(' ') : '';
  if (riscos) {
    const descricao = document.createElement('p');
    descricao.className = 'alerta-inmet-descricao';
    descricao.textContent = riscos;
    cartao.append(descricao);
  }

  const instrucoes = Array.isArray(alerta.instrucoes)
    ? alerta.instrucoes.filter(instrucao => typeof instrucao === 'string' && instrucao.trim())
    : [];
  if (!compacto && instrucoes.length) {
    const acoes = document.createElement('details');
    acoes.className = 'alerta-inmet-acoes';
    const resumoAcoes = document.createElement('summary');
    resumoAcoes.textContent = 'Ações recomendadas';
    acoes.append(resumoAcoes);
    const listaAcoes = document.createElement('ul');
    instrucoes.forEach(instrucao => {
      const item = document.createElement('li');
      item.textContent = instrucao;
      listaAcoes.append(item);
    });
    acoes.append(listaAcoes);
    cartao.append(acoes);
  }

  if (!compacto) {
    const fonte = document.createElement('div');
    fonte.className = 'alerta-inmet-fonte';
    const atribuicao = document.createElement('span');
    atribuicao.textContent = 'Fonte oficial: INMET · Dados via Radar Meteorológico';
    fonte.append(atribuicao);
    const relativo = formatarAtualizacaoRelativa(atualizadoEm);
    if (relativo) {
      const atualizacao = document.createElement('small');
      atualizacao.textContent = `Dados atualizados ${relativo}`;
      fonte.append(atualizacao);
    }
    fonte.append(criarLinkAlerta(URL_INMET, 'Consultar aviso oficial'));
    cartao.append(fonte);
  }
  return cartao;
}

function formatarAtualizacaoRelativa(valor) {
  const timestamp = typeof valor === 'string' ? Date.parse(valor) : NaN;
  if (!Number.isFinite(timestamp)) return '';
  const segundos = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  const relativo = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
  if (segundos < 60) return relativo.format(0, 'second');
  if (segundos < 60 * 60) return relativo.format(-Math.floor(segundos / 60), 'minute');
  if (segundos < 24 * 60 * 60) return relativo.format(-Math.floor(segundos / 3600), 'hour');
  return relativo.format(-Math.floor(segundos / (24 * 3600)), 'day');
}

function formatarValidadeAlerta(inicio, fim) {
  const dataInicio = converterHorarioAlerta(inicio);
  const dataFim = converterHorarioAlerta(fim);
  if (!dataInicio || !dataFim) return 'Período de validade informado pelo INMET';

  const opcoesData = { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' };
  const opcoesHora = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' };
  const diaInicio = dataInicio.toLocaleDateString('pt-BR', opcoesData);
  const horaInicio = dataInicio.toLocaleTimeString('pt-BR', opcoesHora);
  const diaFim = dataFim.toLocaleDateString('pt-BR', opcoesData);
  const horaFim = dataFim.toLocaleTimeString('pt-BR', opcoesHora);
  return diaInicio === diaFim
    ? `Válido ${diaInicio} · ${horaInicio}–${horaFim}`
    : `Válido ${diaInicio} ${horaInicio} – ${diaFim} ${horaFim}`;
}

function converterHorarioAlerta(valor) {
  if (typeof valor !== 'string') return null;
  const data = new Date(`${valor.replace(' ', 'T')}:00-03:00`);
  return Number.isNaN(data.getTime()) ? null : data;
}

function criarLinkAlerta(endereco, rotulo) {
  const link = document.createElement('a');
  link.href = endereco;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = rotulo;
  return link;
}

async function buscarCondicoes(conteudos) {
  try {
    const resposta = await fetch(ENDERECO);
    if (!resposta.ok) throw new Error(`Open-Meteo respondeu com HTTP ${resposta.status}.`);
    const dados = await resposta.json();
    ultimasCondicoes = resumirCondicoes(dados);
    ultimaAtualizacao = Date.now();
    const riscoMudou = atualizarRiscoMeteorologico(ultimasCondicoes.riscoMeteorologico);
    renderizarConteudos(conteudos, ultimasCondicoes);
    if (riscoMudou) window.dispatchEvent(new Event('fluvisense:risco-meteorologico-atualizado'));
  } catch (erro) {
    console.error('Não foi possível carregar as condições meteorológicas da Open-Meteo.', erro);
    ultimaAtualizacao = 0;
    ultimasCondicoes = null;
    const riscoMudou = atualizarRiscoMeteorologico(null);
    if (riscoMudou) window.dispatchEvent(new Event('fluvisense:risco-meteorologico-atualizado'));
    conteudos.forEach(conteudo => {
      conteudo.innerHTML = `
        <div class="clima-aviso" role="status">
          <p>Previsão meteorológica temporariamente indisponível.</p>
          <button class="botao discreto" type="button" onclick="carregarClima(true)">Tentar novamente</button>
        </div>`;
    });
  }
}

function resumirCondicoes(dados) {
  const horarioAtual = dados?.current?.time;
  const temperatura = dados?.current?.temperature_2m;
  const sensacaoTermica = dados?.current?.apparent_temperature;
  const velocidadeVento = dados?.current?.wind_speed_10m;
  const direcaoVento = dados?.current?.wind_direction_10m;
  const rajadas = dados?.hourly?.wind_gusts_10m;
  const temperaturasMinimas = dados?.daily?.temperature_2m_min;
  const temperaturasMaximas = dados?.daily?.temperature_2m_max;
  const horarios = dados?.hourly?.time;
  const precipitacao = dados?.hourly?.precipitation;
  const probabilidades = dados?.hourly?.precipitation_probability;
  if (!Number.isFinite(horarioAtual) || !Number.isFinite(temperatura) || !Number.isFinite(velocidadeVento)
    || !Number.isFinite(direcaoVento) || !Array.isArray(horarios) || !Array.isArray(precipitacao)
    || !Array.isArray(probabilidades) || horarios.length !== precipitacao.length
    || horarios.length !== probabilidades.length) {
    throw new Error('A resposta meteorológica veio incompleta.');
  }

  const inicioPrevisao = Math.floor(horarioAtual / HORA_SEGUNDOS) * HORA_SEGUNDOS;
  const fimPrevisao = inicioPrevisao + 24 * HORA_SEGUNDOS;
  let chuvaPrevista = 0;
  let probabilidadeMaxima = 0;
  let picoHorario = 0;
  let rajadaMaximaPrevista = null;
  let horasPrevistas = 0;
  horarios.forEach((horario, indice) => {
    if (!Number.isFinite(horario) || horario < inicioPrevisao || horario >= fimPrevisao) return;
    const chuva = precipitacao[indice];
    const probabilidade = probabilidades[indice];
    if (!Number.isFinite(chuva) || chuva < 0 || !Number.isFinite(probabilidade)
      || probabilidade < 0 || probabilidade > 100) {
      throw new Error('A API retornou dados horários inválidos.');
    }
    chuvaPrevista += chuva;
    picoHorario = Math.max(picoHorario, chuva);
    probabilidadeMaxima = Math.max(probabilidadeMaxima, probabilidade);
    const rajada = Array.isArray(rajadas) ? rajadas[indice] : null;
    if (Number.isFinite(rajada) && rajada >= 0) {
      rajadaMaximaPrevista = Math.max(rajadaMaximaPrevista ?? 0, rajada);
    }
    horasPrevistas += 1;
  });
  if (horasPrevistas < 24) throw new Error('A previsão não cobre as próximas 24 horas.');

  return {
    chuvaPrevista,
    probabilidadeMaxima,
    picoHorario,
    riscoMeteorologico: classificarRiscoMeteorologico(chuvaPrevista, picoHorario),
    temperatura,
    sensacaoTermica: Number.isFinite(sensacaoTermica) ? sensacaoTermica : null,
    temperaturaMinima: Array.isArray(temperaturasMinimas) && Number.isFinite(temperaturasMinimas[0]) ? temperaturasMinimas[0] : null,
    temperaturaMaxima: Array.isArray(temperaturasMaximas) && Number.isFinite(temperaturasMaximas[0]) ? temperaturasMaximas[0] : null,
    velocidadeVento,
    rajadaMaximaPrevista,
    direcaoVento: direcaoCardinal(direcaoVento),
    horarioAtual,
  };
}

export function classificarRiscoMeteorologico(volume24h, picoHorario) {
  if (!Number.isFinite(volume24h) || volume24h < 0 || !Number.isFinite(picoHorario) || picoHorario < 0) {
    throw new TypeError('Volume e pico horário previstos precisam ser números não negativos.');
  }
  if (volume24h > 100 || picoHorario > 60) return 'vermelho';
  if (volume24h >= 60 || picoHorario >= 30) return 'laranja';
  if (volume24h >= 30 || picoHorario >= 20) return 'amarelo';
  return 'verde';
}

function validarChuvaReal(chuva) {
  if (chuva == null) return null;
  if (!Number.isFinite(chuva.mm) || chuva.mm < 0
    || typeof chuva.stationName !== 'string' || !chuva.stationName.trim()
    || typeof chuva.updatedAt !== 'string' || !Number.isFinite(Date.parse(chuva.updatedAt))) {
    console.warn('realRain24h ignorado: informe mm, stationName e updatedAt válidos.');
    return null;
  }
  return chuva;
}

function renderizarConteudos(conteudos, clima) {
  const html = htmlCondicoes(clima, chuvaRealAtual);
  const atualizado = `Atualizado às ${formatarHorario(clima.horarioAtual * 1000)}`;
  conteudos.forEach(conteudo => {
    conteudo.innerHTML = html;
    const etiquetaAtualizacao = conteudo.closest('.clima-cartao')?.querySelector('.clima-atualizacao');
    if (etiquetaAtualizacao) etiquetaAtualizacao.textContent = atualizado;
  });
}

function direcaoCardinal(graus) {
  const direcoes = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return direcoes[Math.round(((graus % 360) + 360) % 360 / 45) % direcoes.length];
}

function formatarMilimetros(valor) {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatarHorario(horario) {
  return new Date(horario).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function htmlCondicoes(clima, chuvaReal) {
  const formatarTemperatura = valor => Number.isFinite(valor)
    ? valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
    : '--';
  const velocidadeVento = Number.isFinite(clima.rajadaMaximaPrevista)
    ? clima.rajadaMaximaPrevista
    : clima.velocidadeVento;
  const legendaVento = Number.isFinite(clima.rajadaMaximaPrevista)
    ? 'Rajada máxima prevista nas próximas 24h'
    : 'Vento atual';
  const htmlChuvaReal = chuvaReal ? `
    <div class="clima-metrica">
      <span>Chuva medida nas últimas 24h</span>
      <strong>${formatarMilimetros(chuvaReal.mm)} <small>mm</small></strong>
      <small>${escaparHtml(chuvaReal.stationName)} · Leitura às ${escaparHtml(formatarHorario(Date.parse(chuvaReal.updatedAt)))}</small>
    </div>` : '';
  return `
    <div class="clima-grade">
      ${htmlChuvaReal}
      <article class="clima-metrica clima-metrica-chuva">
        <div class="clima-metrica-topo"><span>Chuva prevista nas próximas 24h</span><span class="clima-probabilidade">${Math.round(clima.probabilidadeMaxima)}% de chance horária máx.</span></div>
        <strong class="clima-valor">${formatarMilimetros(clima.chuvaPrevista)} <small>mm</small></strong>
        <p class="clima-detalhe">Pico horário previsto: <strong>${formatarMilimetros(clima.picoHorario)} mm/h</strong></p>
      </article>
      <article class="clima-metrica"><span>Temperatura atual</span><strong class="clima-valor">${formatarTemperatura(clima.temperatura)} <small>°C</small></strong><p class="clima-detalhe">Sensação ${formatarTemperatura(clima.sensacaoTermica)}° · Mín ${formatarTemperatura(clima.temperaturaMinima)}° / Máx ${formatarTemperatura(clima.temperaturaMaxima)}° hoje</p></article>
      <article class="clima-metrica"><span>${legendaVento}</span><strong class="clima-valor">${velocidadeVento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} <small>km/h</small></strong><p class="clima-detalhe">Vento atual: ${clima.velocidadeVento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km/h · ${escaparHtml(clima.direcaoVento)}</p></article>
    </div>
    <p class="clima-atualizado">Risco previsto pelo modelo: <strong>${escaparHtml(NOMES_SITUACAO[clima.riscoMeteorologico])}</strong>. É uma estimativa meteorológica, não uma medição do rio.</p>
    <footer class="clima-fontes"><span>Previsão: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · Avisos: dados do INMET via <a href="${URL_FONTE_ALERTAS}" target="_blank" rel="noopener noreferrer">Radar Meteorológico</a></span><a href="${URL_INMET}" target="_blank" rel="noopener noreferrer">Consultar avisos oficiais do INMET</a></footer>`;
}
