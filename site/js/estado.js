// Estado da tela compartilhado entre as partes do painel.
export const estadoTela = {
  pagina: 'inicio',
  aba: 'situacao',
  modoPainel: 'real',
  riscoMeteorologico: null,
  pontos: [], // última lista de pontos carregada no painel
  rios: [],
};

const NIVEIS_SITUACAO = ['verde', 'amarelo', 'laranja', 'vermelho'];

export function atualizarRiscoMeteorologico(risco) {
  const validos = [...NIVEIS_SITUACAO];
  if (risco !== null && !validos.includes(risco)) {
    throw new TypeError('Risco meteorológico inválido.');
  }
  const mudou = estadoTela.riscoMeteorologico !== risco;
  estadoTela.riscoMeteorologico = risco;
  return mudou;
}

export function aplicarRiscoMeteorologico(situacao, temOcorrencia = false) {
  if (temOcorrencia || !['laranja', 'vermelho'].includes(estadoTela.riscoMeteorologico)) return situacao;
  const nivel = NIVEIS_SITUACAO.indexOf(situacao);
  if (nivel < 1) return situacao;
  return NIVEIS_SITUACAO[Math.min(nivel + 1, NIVEIS_SITUACAO.length - 1)];
}
