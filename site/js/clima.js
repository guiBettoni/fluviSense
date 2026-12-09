import { atualizarRiscoMeteorologico } from './estado.js?v=20261209-1';
import { escaparHtml, NOMES_SITUACAO } from './formatacao.js?v=20261209-1';

const ENDERECO = 'https://api.open-meteo.com/v1/forecast?latitude=-27.6455&longitude=-48.6697&current=temperature_2m%2Cwind_speed_10m%2Cwind_direction_10m&hourly=precipitation%2Cprecipitation_probability&forecast_days=2&timezone=America%2FSao_Paulo&timeformat=unixtime&wind_speed_unit=kmh';
const HORA_SEGUNDOS = 60 * 60;
const MEIA_HORA_MS = 30 * 60 * 1000;
const TENTATIVA_INTERVALO_MS = 5 * 60 * 1000;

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
  const velocidadeVento = dados?.current?.wind_speed_10m;
  const direcaoVento = dados?.current?.wind_direction_10m;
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
    horasPrevistas += 1;
  });
  if (horasPrevistas < 24) throw new Error('A previsão não cobre as próximas 24 horas.');

  return {
    chuvaPrevista,
    probabilidadeMaxima,
    picoHorario,
    riscoMeteorologico: classificarRiscoMeteorologico(chuvaPrevista, picoHorario),
    temperatura,
    velocidadeVento,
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
  conteudos.forEach(conteudo => { conteudo.innerHTML = html; });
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
  const atualizado = formatarHorario(clima.horarioAtual * 1000);
  const htmlChuvaReal = chuvaReal ? `
    <div class="clima-metrica">
      <span>Chuva medida nas últimas 24h</span>
      <strong>${formatarMilimetros(chuvaReal.mm)} <small>mm</small></strong>
      <small>${escaparHtml(chuvaReal.stationName)} · Leitura às ${escaparHtml(formatarHorario(Date.parse(chuvaReal.updatedAt)))}</small>
    </div>` : '';
  return `
    <div class="clima-grade">
      ${htmlChuvaReal}
      <div class="clima-metrica"><span>Previsão de chuva (24h)</span><strong>${formatarMilimetros(clima.chuvaPrevista)} <small>mm</small></strong><small>Pico: ${formatarMilimetros(clima.picoHorario)} mm/h · <span title="Maior probabilidade horária prevista nas próximas 24 horas">pico de probabilidade ${Math.round(clima.probabilidadeMaxima)}%</span></small></div>
      <div class="clima-metrica"><span>Vento atual</span><strong>${clima.velocidadeVento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} <small>km/h · ${clima.direcaoVento}</small></strong></div>
      <div class="clima-metrica"><span>Temperatura atual</span><strong>${clima.temperatura.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} <small>°C</small></strong></div>
    </div>
    <p class="clima-atualizado">Risco previsto: <strong>${escaparHtml(NOMES_SITUACAO[clima.riscoMeteorologico])}</strong> · Modelo meteorológico · Open-Meteo · Atualizado às ${escaparHtml(atualizado)}</p>`;
}
