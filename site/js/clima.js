import { escaparHtml } from './formatacao.js';

const ENDERECO = 'https://api.open-meteo.com/v1/forecast?latitude=-27.6455&longitude=-48.6697&current=wind_speed_10m%2Cwind_direction_10m&hourly=precipitation&past_days=1&forecast_days=2&timezone=America%2FSao_Paulo&timeformat=unixtime&wind_speed_unit=kmh';
const HORA_MS = 60 * 60 * 1000;
const MEIA_HORA_MS = 30 * 60 * 1000;
const TENTATIVA_INTERVALO_MS = 5 * 60 * 1000;

let ultimaAtualizacao = 0;
let ultimaTentativa = 0;
let requisicaoAtual = null;

export function carregarClima(forcar = false) {
  const conteudos = ['clima-conteudo-inicio', 'clima-conteudo']
    .map(id => document.getElementById(id))
    .filter(Boolean);
  if (!conteudos.length) return Promise.resolve();
  const agora = Date.now();
  if (requisicaoAtual) return requisicaoAtual;
  if (!forcar && ultimaAtualizacao && agora - ultimaAtualizacao < MEIA_HORA_MS) return Promise.resolve();
  if (!forcar && !ultimaAtualizacao && ultimaTentativa && agora - ultimaTentativa < TENTATIVA_INTERVALO_MS) return Promise.resolve();

  ultimaTentativa = agora;
  conteudos.forEach(conteudo => {
    conteudo.setAttribute('aria-busy', 'true');
    conteudo.innerHTML = '<p class="texto-apagado">Carregando condições climáticas...</p>';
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
    const clima = resumirCondicoes(dados);
    conteudos.forEach(conteudo => { conteudo.innerHTML = htmlCondicoes(clima); });
    ultimaAtualizacao = Date.now();
  } catch (erro) {
    conteudos.forEach(conteudo => {
      conteudo.innerHTML = `
        <div class="clima-erro" role="alert">
          <p>Não foi possível carregar as condições climáticas: ${escaparHtml(erro.message)}</p>
          <button class="botao" type="button" onclick="carregarClima(true)">Tentar novamente</button>
        </div>`;
    });
  }
}

function resumirCondicoes(dados) {
  const horarioAtual = dados?.current?.time;
  const velocidadeVento = dados?.current?.wind_speed_10m;
  const direcaoVento = dados?.current?.wind_direction_10m;
  const horarios = dados?.hourly?.time;
  const precipitacao = dados?.hourly?.precipitation;
  if (!Number.isFinite(horarioAtual) || !Number.isFinite(velocidadeVento) || !Number.isFinite(direcaoVento)
    || !Array.isArray(horarios) || !Array.isArray(precipitacao) || horarios.length !== precipitacao.length) {
    throw new Error('A resposta da previsão veio incompleta.');
  }

  const inicioPassado = horarioAtual - 24 * HORA_MS / 1000;
  const fimPrevisao = horarioAtual + 24 * HORA_MS / 1000;
  let chuvaPassada = 0;
  let chuvaPrevista = 0;
  let horasPassadas = 0;
  let horasPrevistas = 0;
  horarios.forEach((horario, indice) => {
    const instante = horario;
    if (instante < inicioPassado || instante > fimPrevisao || instante === horarioAtual) return;
    const chuva = precipitacao[indice];
    if (!Number.isFinite(chuva) || chuva < 0) throw new Error('A API retornou precipitação inválida.');
    if (instante < horarioAtual) {
      chuvaPassada += chuva;
      horasPassadas += 1;
    } else {
      chuvaPrevista += chuva;
      horasPrevistas += 1;
    }
  });
  if (!horasPassadas || !horasPrevistas) throw new Error('Não há dados horários suficientes para as últimas e próximas 24 horas.');

  return {
    chuvaPassada,
    chuvaPrevista,
    velocidadeVento,
    direcaoVento: direcaoCardinal(direcaoVento),
    horarioAtual,
  };
}

function direcaoCardinal(graus) {
  const direcoes = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return direcoes[Math.round(((graus % 360) + 360) % 360 / 45) % direcoes.length];
}

function formatarMilimetros(valor) {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function htmlCondicoes(clima) {
  const atualizado = new Date(clima.horarioAtual * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `
    <div class="clima-grade">
      <div class="clima-metrica"><span>Chuva nas últimas 24h</span><strong>${formatarMilimetros(clima.chuvaPassada)} <small>mm</small></strong></div>
      <div class="clima-metrica"><span>Previsão para as próximas 24h</span><strong>${formatarMilimetros(clima.chuvaPrevista)} <small>mm</small></strong></div>
      <div class="clima-metrica"><span>Vento atual</span><strong>${clima.velocidadeVento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} <small>km/h · ${clima.direcaoVento}</small></strong></div>
    </div>
    <p class="clima-atualizado">Open-Meteo · Atualizado às ${atualizado}</p>`;
}
