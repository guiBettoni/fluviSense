// Aba "Situação dos pontos": tabela com o estado atual de cada ponto ativo.
import { CONFIGURACAO } from './configuracao.js';
import { api, sessao } from './api.js';
import { aplicarRiscoMeteorologico, estadoTela } from './estado.js?v=20261209-1';
import { carregarPontos } from './dados.js?v=20261209-1';
import { escaparHtml, formatarCm, formatarDataHora, seloSituacao, seloValidade } from './formatacao.js';
import { blocoCarregando, blocoErro, blocoEstado, linhaEstado } from './interface.js';
import { carregarClima } from './clima.js?v=20261209-6';

const COLUNAS = 7;
let atualizacao = null;
let jaCarregou = false;
const tendencias = new Map();
const tendenciasEmConsulta = new Map();

// modo: 'real' (sensor e manual) ou 'simulada' (só dados de teste).
export function escolherModoPainel(modo) {
  estadoTela.modoPainel = modo === 'simulada' ? 'simulada' : 'real';
  document.querySelectorAll('[data-modo]').forEach(botao => {
    botao.setAttribute('aria-pressed', String(botao.dataset.modo === estadoTela.modoPainel));
  });
  mostrarPainel();
}

export async function mostrarPainel() {
  iniciarAtualizacao();
  carregarClima();
  const corpo = document.getElementById('painel-linhas');
  if (!corpo) return;
  if (!jaCarregou) corpo.innerHTML = linhaEstado(COLUNAS, blocoCarregando('Carregando pontos...'));
  let pontos;
  try {
    pontos = (await carregarPontos()).filter(ponto => ponto.ativo);
    jaCarregou = true;
  } catch (erro) {
    corpo.innerHTML = linhaEstado(COLUNAS, blocoErro(erro.message, 'mostrarPainel()'));
    return;
  }
  const simulado = estadoTela.modoPainel === 'simulada';
  const estadoParaPonto = ponto => {
    const estado = simulado ? ponto.estado_simulado : ponto.estado_real;
    return simulado ? estado : {
      ...estado,
      situacao: aplicarRiscoMeteorologico(estado.situacao, Boolean(estado.ocorrencia)),
    };
  };
  const estados = pontos.map(estadoParaPonto);
  const contar = condicao => estados.filter(condicao).length;
  escreverTexto('painel-pontos', pontos.length);
  escreverTexto('painel-atual', contar(e => !['sem_dados', 'desatualizado'].includes(e.situacao)));
  escreverTexto('painel-sem-atual', contar(e => ['sem_dados', 'desatualizado'].includes(e.situacao)));
  escreverTexto('painel-alerta', contar(e => ['laranja', 'vermelho'].includes(e.situacao)));
  escreverTexto('painel-suspeitas', contar(e => e.validade === 'suspeita' || e.ultima_recebida_invalida));

  const nota = document.getElementById('painel-nota-modo');
  if (nota) {
    nota.textContent = simulado
      ? 'Mostrando só dados simulados. Eles nunca aparecem no mapa público.'
      : 'Mostrando só dados reais (sensor e registro manual), com o mesmo cálculo do mapa público.';
  }

  if (!pontos.length) {
    corpo.innerHTML = linhaEstado(COLUNAS, blocoEstado({
      nomeIcone: 'local',
      titulo: 'Nenhum ponto ativo',
      texto: 'Cadastre um rio e um ponto de monitoramento para começar.',
      acao: '<button class="botao principal" type="button" onclick="mostrarAba(\'pontos\')">Ir para Rios e pontos</button>',
    }));
    return;
  }

  corpo.innerHTML = pontos.map((ponto, indice) => {
    const e = estados[indice];
    const estadoOriginal = simulado ? e : ponto.estado_real;
    const observacoes = [
      e.desatualizado ? 'Dado desatualizado' : '',
      e.ultima_recebida_invalida ? 'Última leitura inválida' : '',
      e.ocorrencia ? `Ocorrência: ${escaparHtml(e.ocorrencia.motivo)}` : '',
      !simulado && e.situacao !== estadoOriginal.situacao ? 'Elevado pelo risco meteorológico previsto' : '',
      Number.isFinite(e.taxa_subida_cm_h) && e.taxa_subida_cm_h >= 15
        ? `Subida rápida: ${e.taxa_subida_cm_h.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} cm/h` : '',
      ponto.distancia_atencao_cm === null ? 'Sem critérios' : (ponto.criterios_provisorios ? 'Critérios provisórios' : ''),
    ].filter(Boolean);
    return `
      <tr class="${simulado ? 'linha-simulada' : ''}">
        <td data-label="Ponto"><span><strong>${escaparHtml(ponto.codigo)}</strong><span class="celula-secundaria">${escaparHtml(ponto.nome)}</span></span></td>
        <td data-label="Rio">${escaparHtml(ponto.rio_nome || '–')}</td>
        <td data-label="Distância" class="num"><span class="painel-distancia"><strong>${formatarCm(e.distancia_cm)}</strong><span id="painel-tendencia-${ponto.id}" class="tendencia-leitura" aria-live="polite" aria-atomic="true">${htmlTendencia(ponto, e, simulado)}</span></span></td>
        <td data-label="Medida em" class="num">${formatarDataHora(e.medida_em)}</td>
        <td data-label="Validade">${seloValidade(e.validade) || '–'}</td>
        <td data-label="Situação">${seloSituacao(e.situacao)}</td>
        <td data-label="Observações"><span class="texto-pequeno texto-secundario">${observacoes.join(' · ') || '–'}</span></td>
      </tr>`;
  }).join('');
  if (!simulado) pontos.forEach(ponto => atualizarTendencia(ponto));
}

// Atualiza a tabela sozinha enquanto a aba estiver aberta.
function iniciarAtualizacao() {
  if (atualizacao) return;
  atualizacao = setInterval(() => {
    if (estadoTela.pagina === 'painel' && estadoTela.aba === 'situacao' && sessao.ativa()) mostrarPainel();
  }, CONFIGURACAO.api.intervaloAtualizacaoMs);
}

function escreverTexto(id, valor) {
  const elemento = document.getElementById(id);
  if (elemento) elemento.textContent = valor;
}

function chaveLeitura(estado) {
  return `${estado.medida_em || ''}|${estado.distancia_cm ?? ''}`;
}

function htmlTendencia(ponto, estado, simulado) {
  if (simulado) return '<span class="tendencia-neutra" title="A tendência é calculada apenas com medições reais.">Somente dados reais</span>';
  if (estado.distancia_cm === null || !estado.medida_em) return '<span class="tendencia-neutra">Sem leitura comparável</span>';
  const cache = tendencias.get(ponto.id);
  if (!cache || cache.chave !== chaveLeitura(estado)) return '<span class="tendencia-neutra">Buscando tendência...</span>';
  if (cache.tipo === 'erro') return `<span class="tendencia-neutra" title="${escaparHtml(cache.mensagem)}">Tendência indisponível</span>`;
  if (cache.tipo === 'insuficiente') return '<span class="tendencia-neutra">Sem leitura anterior válida</span>';
  if (cache.tipo === 'estavel') return `<span class="tendencia-estavel" title="${escaparHtml(cache.titulo)}">● Estável</span>`;
  const subindo = cache.tipo === 'subindo';
  const direcao = subindo ? '▲ Água subindo' : '▼ Água baixando';
  const suspeita = estado.validade === 'suspeita' ? ' · leitura suspeita' : '';
  return `<span class="tendencia-${cache.tipo}" title="${escaparHtml(cache.titulo)}">${direcao} · ${cache.variacao.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} cm${suspeita}</span>`;
}

async function atualizarTendencia(ponto) {
  const estado = ponto.estado_real;
  if (estado.distancia_cm === null || !estado.medida_em) return;
  const chave = chaveLeitura(estado);
  const cache = tendencias.get(ponto.id);
  if (cache?.chave === chave && (cache.tipo !== 'erro' || Date.now() < cache.tentarNovamenteEm)) return;
  const consulta = tendenciasEmConsulta.get(ponto.id);
  if (consulta?.chave === chave) return;
  const promessa = api.medicoes(ponto.id, { modo: 'real', limite: 2000 })
    .then(medicoes => {
      if (tendenciasEmConsulta.get(ponto.id)?.chave !== chave) return;
      const indiceAtual = medicoes.findIndex(medicao => (
        medicao.medida_em === estado.medida_em
        && Number(medicao.distancia_cm) === Number(estado.distancia_cm)
      ));
      const horarioAtual = new Date(estado.medida_em).getTime();
      const anterior = indiceAtual >= 0
        ? medicoes.slice(indiceAtual + 1).find(medicao => medicao.validade === 'valida')
        : medicoes.find(medicao => medicao.validade === 'valida' && new Date(medicao.medida_em).getTime() < horarioAtual);
      if (!anterior) {
        tendencias.set(ponto.id, { chave, tipo: 'insuficiente' });
        return;
      }
      const variacao = Number(anterior.distancia_cm) - Number(estado.distancia_cm);
      const tipo = variacao === 0 ? 'estavel' : variacao > 0 ? 'subindo' : 'baixando';
      tendencias.set(ponto.id, {
        chave,
        tipo,
        variacao: Math.abs(variacao),
        titulo: `Leitura atual comparada com a última válida (${formatarDataHora(anterior.medida_em)})`,
      });
    })
    .catch(erro => {
      if (tendenciasEmConsulta.get(ponto.id)?.chave !== chave) return;
      tendencias.set(ponto.id, { chave, tipo: 'erro', mensagem: erro.message, tentarNovamenteEm: Date.now() + 60000 });
    })
    .finally(() => {
      if (tendenciasEmConsulta.get(ponto.id)?.chave === chave) tendenciasEmConsulta.delete(ponto.id);
    });
  tendenciasEmConsulta.set(ponto.id, { chave, promessa });
  await promessa;
  const elemento = document.getElementById(`painel-tendencia-${ponto.id}`);
  if (elemento?.isConnected) elemento.innerHTML = htmlTendencia(ponto, estado, false);
}
