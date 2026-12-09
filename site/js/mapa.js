// Mapa público (Leaflet) e números da página inicial.
// "L" é o nome global que a biblioteca Leaflet cria; não dá para traduzir.
import { CONFIGURACAO } from './configuracao.js';
import { api } from './api.js';
import { aplicarRiscoMeteorologico, estadoTela } from './estado.js?v=20261209-1';
import { NOMES_SITUACAO, escaparHtml, formatarCm, formatarDataHora, seloSituacao } from './formatacao.js?v=20261209-1';
import { icone } from './icones.js';
import { blocoCarregando, blocoErro, blocoEstado } from './interface.js';

let mapa = null;
let marcadores = new Map();
let atualizacao = null;
let pontosCarregados = [];
let erroCarregamento = '';
let jaCarregou = false;
let focoPendente = null;
let filtroRio = '';
let riosDisponiveis = [];

export function iniciarMapa() {
  if (!atualizacao) {
    atualizacao = setInterval(() => {
      if (estadoTela.pagina === 'mapa') mostrarMapa();
    }, CONFIGURACAO.api.intervaloAtualizacaoMs);
  }
  if (mapa || typeof L === 'undefined') return;
  mapa = L.map('mapa', { zoomControl: true }).setView(CONFIGURACAO.centro, CONFIGURACAO.aproximacao);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; colaboradores do OpenStreetMap',
    maxZoom: 19,
  }).addTo(mapa);
}

export async function mostrarMapa() {
  const lista = document.getElementById('mapa-pontos');
  if (!jaCarregou && lista) lista.innerHTML = blocoCarregando('Carregando pontos...');
  try {
    const [pontos, rios] = await Promise.all([api.pontosPublicos(), api.rios()]);
    pontosCarregados = pontos;
    if (focoPendente !== null) {
      if (pontos.some(ponto => ponto.id === focoPendente)) prepararFocoPonto(focoPendente);
      else focoPendente = null;
    }
    erroCarregamento = '';
    jaCarregou = true;
    preencherFiltroRios(rios);
  } catch (erro) {
    erroCarregamento = erro.message;
  }
  desenharMapa();
}

function preencherFiltroRios(rios) {
  riosDisponiveis = [...new Set(rios.map(rio => rio.nome).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (filtroRio && !riosDisponiveis.includes(filtroRio)) filtroRio = '';
  const grupo = document.getElementById('mapa-rios-pills');
  if (!grupo) return;
  grupo.innerHTML = ['', ...riosDisponiveis].map(rio => `
    <button class="filtro-pill" type="button" data-rio="${escaparHtml(rio)}" aria-pressed="${String(filtroRio === rio)}">
      ${escaparHtml(rio || 'Todos')}
    </button>`).join('');
  grupo.querySelectorAll('[data-rio]').forEach(botao => {
    botao.addEventListener('click', () => {
      filtroRio = botao.dataset.rio || '';
      preencherFiltroRios(riosDisponiveis.map(nome => ({ nome })));
      desenharMapa();
    });
  });
}

function pontosVisiveis() {
  const situacao = document.getElementById('mapa-situacao')?.value || '';
  return pontosCarregados.filter(ponto => {
    if (filtroRio && ponto.rio_nome !== filtroRio) return false;
    if (situacao && !correspondeSituacao(situacaoDoPonto(ponto), situacao)) return false;
    return true;
  });
}

function situacaoDoPonto(ponto) {
  return aplicarRiscoMeteorologico(ponto.estado.situacao, Boolean(ponto.estado.ocorrencia));
}

function correspondeSituacao(situacaoPonto, filtro) {
  if (filtro === 'sem_dado_atual') return ['sem_dados', 'desatualizado'].includes(situacaoPonto);
  return situacaoPonto === filtro;
}

export function aplicarFiltros() {
  desenharMapa();
}

// Linhas de explicação da situação do ponto (usadas na lista e no balão do mapa).
function explicacoes(ponto) {
  const e = ponto.estado;
  const linhas = e.distancia_cm === null
    ? ['Nenhuma medição real recebida.']
    : [`Distância sensor → água: <strong>${formatarCm(e.distancia_cm)}</strong>`, `Medida em ${formatarDataHora(e.medida_em)}`];
  if (e.desatualizado) linhas.push('<span class="alerta-texto">Dado desatualizado: não representa a condição atual.</span>');
  if (e.validade === 'suspeita') linhas.push('<span class="alerta-texto">Leitura suspeita (variação brusca), aguardando confirmação.</span>');
  if (e.ocorrencia) linhas.push(`<span class="alerta-texto">Ocorrência registrada pelo operador: ${escaparHtml(e.ocorrencia.motivo)}</span>`);
  if (Number.isFinite(e.taxa_subida_cm_h) && e.taxa_subida_cm_h >= 15) {
    linhas.push(`<span class="alerta-texto">Subida rápida: ${e.taxa_subida_cm_h.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} cm/h.</span>`);
  }
  if (situacaoDoPonto(ponto) !== e.situacao) linhas.push('<span class="alerta-texto">Situação elevada um nível pela previsão meteorológica de Alerta ou Crítico.</span>');
  if (!ponto.possui_criterios) linhas.push('Ponto sem critérios de classificação.');
  else if (ponto.criterios_provisorios) linhas.push('Critérios provisórios, sem referência hidrológica validada.');
  return linhas;
}

export function focarPonto(id) {
  const pontoId = Number(id);
  const ponto = pontosCarregados.find(item => item.id === pontoId);
  if (ponto) {
    const seletorSituacao = document.getElementById('mapa-situacao');
    const mudouFiltro = Boolean(
      (filtroRio && filtroRio !== ponto.rio_nome)
      || (seletorSituacao?.value && !correspondeSituacao(situacaoDoPonto(ponto), seletorSituacao.value)),
    );
    if (mudouFiltro) {
      filtroRio = '';
      preencherFiltroRios(riosDisponiveis.map(nome => ({ nome })));
      if (seletorSituacao) seletorSituacao.value = '';
      focoPendente = pontoId;
      desenharMapa();
      return;
    }
  }
  const marcador = marcadores.get(pontoId);
  if (!marcador || !mapa) {
    focoPendente = pontoId;
    return;
  }
  focoPendente = null;
  mapa.flyTo(marcador.getLatLng(), Math.max(mapa.getZoom(), 14), { duration: 0.6 });
  marcador.openPopup();
  if (window.matchMedia('(max-width: 1024px)').matches) document.getElementById('mapa')?.scrollIntoView({ behavior: 'smooth' });
}

export function prepararFocoPonto(id) {
  focoPendente = Number(id);
  const ponto = pontosCarregados.find(item => item.id === focoPendente);
  if (!ponto) return;
  filtroRio = '';
  preencherFiltroRios(riosDisponiveis.map(nome => ({ nome })));
  const seletorSituacao = document.getElementById('mapa-situacao');
  if (seletorSituacao) seletorSituacao.value = '';
}

function desenharMapa() {
  const pontos = pontosVisiveis();
  const lista = document.getElementById('mapa-pontos');
  if (lista) {
    if (erroCarregamento && !pontosCarregados.length) {
      lista.innerHTML = blocoErro(erroCarregamento, 'mostrarMapa()');
    } else if (!pontos.length) {
      lista.innerHTML = blocoEstado({
        nomeIcone: 'local',
        titulo: pontosCarregados.length ? 'Nenhum ponto neste filtro' : 'Nenhum ponto cadastrado',
        texto: pontosCarregados.length ? 'Mude o rio ou a situação para ver outros pontos.' : 'Os pontos aparecem aqui assim que o operador cadastrar.',
        compacto: true,
      });
    } else {
      lista.innerHTML = pontos.map(ponto => `
        <button class="ponto-linha" type="button" onclick="focarPonto(${ponto.id})" ${mapa ? '' : 'disabled'}>
          <span class="ponto-linha-topo"><strong>${escaparHtml(ponto.nome)}</strong>${seloSituacao(situacaoDoPonto(ponto))}</span>
          <span class="texto-pequeno texto-apagado">${escaparHtml(ponto.rio_nome || 'Rio não informado')}${ponto.bairro ? ` · ${escaparHtml(ponto.bairro)}` : ''}</span>
          <span class="observacoes">${explicacoes(ponto).map(linha => `<span>${linha}</span>`).join('')}</span>
        </button>`).join('');
    }
  }
  if (!mapa) {
    const tela = document.getElementById('mapa');
    if (tela && !tela.querySelector('.mapa-aviso')) {
      tela.innerHTML = `<div class="mapa-aviso">${blocoEstado({ nomeIcone: 'mapa', titulo: 'Mapa indisponível', texto: 'A biblioteca de mapas não carregou (verifique a internet). A lista de pontos continua disponível.' })}</div>`;
    }
    return;
  }
  marcadores.forEach(marcador => marcador.remove());
  marcadores = new Map();
  pontos.forEach(ponto => {
    const situacao = situacaoDoPonto(ponto);
    const desenho = L.divIcon({
      className: '',
      html: `<div class="mapa-marcador ${situacao}"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    const marcador = L.marker([ponto.latitude, ponto.longitude], { icon: desenho, title: `${ponto.nome}: ${NOMES_SITUACAO[situacao]}`, keyboard: true })
      .addTo(mapa)
      .bindPopup(`<strong>${escaparHtml(ponto.nome)}</strong> <span class="texto-apagado">(${escaparHtml(ponto.codigo)})</span><br>${seloSituacao(situacao)}<br>${explicacoes(ponto).join('<br>')}`);
    marcadores.set(ponto.id, marcador);
  });
  mapa.invalidateSize();
  if (focoPendente !== null && marcadores.has(focoPendente)) {
    const pontoId = focoPendente;
    focoPendente = null;
    focarPonto(pontoId);
  }
}

// Números da página inicial, calculados com os mesmos dados públicos do mapa.
export async function mostrarNumerosInicio() {
  const rede = document.getElementById('inicio-rede');
  if (rede) {
    rede.setAttribute('aria-busy', 'true');
    rede.innerHTML = blocoCarregando('Carregando rios e pontos...');
  }
  try {
    const pontos = await api.pontosPublicos();
    const comDadoAtual = pontos.filter(p => !['sem_dados', 'desatualizado'].includes(p.estado.situacao)).length;
    const escrever = (id, valor) => { const elemento = document.getElementById(id); if (elemento) elemento.textContent = valor; };
    escrever('inicio-pontos', pontos.length);
    escrever('inicio-atual', comDadoAtual);
    escrever('inicio-sem-atual', pontos.length - comDadoAtual);
    escrever('inicio-rios', new Set(pontos.map(p => p.rio_nome).filter(Boolean)).size);
    if (rede) {
      rede.setAttribute('aria-busy', 'false');
      if (!pontos.length) {
        rede.innerHTML = blocoEstado({
          nomeIcone: 'local',
          titulo: 'Nenhum ponto disponível',
          texto: 'Os pontos ativos aparecerão aqui quando estiverem cadastrados.',
          compacto: true,
        });
      } else {
        const ordenados = [...pontos].sort((a, b) => String(a.rio_nome || '').localeCompare(String(b.rio_nome || ''), 'pt-BR'));
        rede.innerHTML = ordenados.map(ponto => {
          const rio = escaparHtml(ponto.rio_nome || 'Rio não informado');
          const local = escaparHtml(ponto.nome);
          const situacao = aplicarRiscoMeteorologico(ponto.estado.situacao, Boolean(ponto.estado.ocorrencia));
          const semDadoAtual = ['sem_dados', 'desatualizado'].includes(ponto.estado.situacao);
          const ultimaLeitura = resumoUltimaLeitura(ponto.estado);
          const nomeSituacao = NOMES_SITUACAO[situacao] || 'Sem dado atual';
          return `
            <button class="inicio-ponto" type="button" onclick="abrirPontoNoMapa(${Number(ponto.id)})" aria-label="Ver ${rio}, ponto ${local}, situação ${escaparHtml(nomeSituacao)}${semDadoAtual ? `. ${escaparHtml(ultimaLeitura)}` : ''}, no mapa">
              <span class="inicio-ponto-icone">${icone('local')}</span>
              <span class="inicio-ponto-dados">
                <span class="inicio-ponto-rio">${rio}</span>
                <span class="inicio-ponto-local">${local}</span>
                ${semDadoAtual
                  ? `<span class="inicio-ponto-ultima-leitura">${escaparHtml(ultimaLeitura)}</span>`
                  : '<span class="inicio-ponto-nota">Ponto de referência</span>'}
                <span class="inicio-ponto-status">${seloSituacao(situacao)}</span>
              </span>
              <span class="inicio-ponto-acesso">${icone('seta-direita')}</span>
            </button>`;
        }).join('');
      }
    }
  } catch (erro) {
    if (rede) {
      rede.setAttribute('aria-busy', 'false');
      rede.innerHTML = blocoErro(erro.message, 'mostrarNumerosInicio()');
    }
  }
}

function resumoUltimaLeitura(estado) {
  const dados = [];
  if (estado.medida_em) dados.push(formatarDataHora(estado.medida_em));
  if (estado.distancia_cm !== null && estado.distancia_cm !== undefined) dados.push(formatarCm(estado.distancia_cm));
  if (dados.length) return `Última leitura válida: ${dados.join(' · ')}`;
  if (estado.ultima_recebida_invalida) return 'Última leitura recebida foi inválida';
  return 'Nenhuma leitura registrada';
}
