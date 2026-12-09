// Ponto de partida do site: liga os módulos e expõe as funções usadas no HTML.
import { inserirIcones } from './icones.js';
import { alternarTema, iniciarTema } from './tema.js';
import { fecharDialogo } from './interface.js';
import { alternarMenu, abrirPontoNoMapa, focarConteudo, iniciarNavegacao, irPara, mostrarAba } from './navegacao.js?v=20261209-6';
import { entrar, sair } from './autenticacao.js?v=20261209-1';
import { aplicarFiltros, focarPonto, mostrarMapa, mostrarNumerosInicio } from './mapa.js?v=20261209-2';
import { escolherModoPainel, mostrarPainel } from './painel.js?v=20261209-6';
import {
  abrirFormularioPonto, abrirFormularioRio, copiarChaveSensor, desativarPonto, excluirPonto, excluirRio,
  gerarChaveSensor, mostrarAbaPontos, reativarPonto, salvarPonto, salvarRio,
} from './pontos.js?v=20261209-1';
import { abrirFormularioMedicao, carregarHistorico, exportarHistorico, mostrarAbaMedicoes, salvarMedicao, selecionarPeriodoHistorico } from './medicoes.js?v=20261209-1';
import { carregarClima } from './clima.js?v=20261209-6';
import { apagarSimulacao, atualizarDicaCenario, gerarSimulacao, mostrarSituacaoSimulada } from './simulacao.js?v=20261209-1';
import { abrirFormularioOcorrencia, encerrarOcorrencia, mostrarOcorrencias, salvarOcorrencia } from './ocorrencias.js?v=20261209-1';
import { exportarAuditoria, mostrarAuditoria } from './auditoria.js';

// Funções chamadas pelos atributos onclick/onchange/onsubmit do index.html e do HTML gerado.
// Módulos JavaScript não ficam visíveis para o HTML; por isso elas são colocadas em "window".
Object.assign(window, {
  irPara, abrirPontoNoMapa, mostrarAba, alternarMenu, focarConteudo, fecharDialogo, alternarTema,
  entrar, sair,
  aplicarFiltros, focarPonto, mostrarMapa,
  mostrarNumerosInicio,
  escolherModoPainel, mostrarPainel,
  abrirFormularioRio, salvarRio, excluirRio, abrirFormularioPonto, salvarPonto, desativarPonto, excluirPonto, reativarPonto,
  gerarChaveSensor, copiarChaveSensor, mostrarAbaPontos,
  carregarHistorico, exportarHistorico, abrirFormularioMedicao, salvarMedicao, mostrarAbaMedicoes,
  selecionarPeriodoHistorico, carregarClima,
  gerarSimulacao, apagarSimulacao, atualizarDicaCenario, mostrarSituacaoSimulada,
  mostrarOcorrencias, abrirFormularioOcorrencia, salvarOcorrencia, encerrarOcorrencia,
  exportarAuditoria, mostrarAuditoria,
});

window.addEventListener('DOMContentLoaded', () => {
  inserirIcones();
  iniciarTema();
  iniciarNavegacao();
});
