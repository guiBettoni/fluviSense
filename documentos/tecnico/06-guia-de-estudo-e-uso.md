# Guia de estudo e uso do FluviSense

Este guia explica o que o sistema faz, como percorrer suas funções e como responder às perguntas mais prováveis numa apresentação. A referência técnica detalhada está em [Arquitetura e dados](03-arquitetura-e-dados.md), [Requisitos](02-requisitos.md) e [Validação](05-validacao.md).

## 1. O projeto em uma frase

O FluviSense organiza pontos de monitoramento de rios, registra a distância entre um sensor instalado acima da água e a superfície do rio, confere as leituras e apresenta a situação de cada ponto num mapa e num painel.

Ele é **complementar** ao trabalho dos órgãos oficiais: não prevê enchentes, não emite alertas oficiais e não substitui a Defesa Civil.

## 2. O que é cada parte

| Parte | O que faz |
|---|---|
| **Site** | Interface que a pessoa abre no navegador. Mostra o início, o mapa público e as telas do operador. Foi feito com HTML, CSS e JavaScript. |
| **API** | Servidor em Python com FastAPI. Recebe pedidos do site e dos dispositivos, aplica as regras e devolve resultados. |
| **Banco PostgreSQL** | Guarda rios, pontos, medições, ocorrências, operador e auditoria. O banco é separado da API e precisa estar ligado para o sistema funcionar. |
| **Ponto de monitoramento** | Local cadastrado, associado a um rio e a um sensor. Guarda localização, critérios de classificação e parâmetros de validação. |
| **Medição** | Valor de distância em centímetros, horário, ponto, origem e resultado da validação. |
| **Sensor físico** | Dispositivo que, quando instalado e programado, envia medições à API usando a chave daquele ponto. A integração física não foi validada nesta versão. |
| **Simulação** | Série de valores fictícios gerada pelo sistema para demonstrar e testar os fluxos. Fica separada das medições reais. |

### Rios e pontos cadastrados para teste

Há um ponto de referência cadastrado para cada rio abaixo. As localidades são usadas para teste e não confirmam a existência de sensor ou estação instalada.

| Rio | Pontos | Observação |
|---|---:|---|
| Rio Aririú | 1 | Localidade usada para teste; não confirma a existência de sensor ou estação instalada. |
| Rio Cubatão | 1 | Localidade usada para teste; não confirma a existência de sensor ou estação instalada. |
| Rio da Madre | 1 | Localidade usada para teste; não confirma a existência de sensor ou estação instalada. |
| Rio Imaruim | 1 | Localidade usada para teste; não confirma a existência de sensor ou estação instalada. |
| Rio Passa Vinte | 1 | Localidade usada para teste; não confirma a existência de sensor ou estação instalada. |

O caminho normal dos dados é:

1. O site ou o sensor envia um pedido à API.
2. A API confere acesso, ponto e dados recebidos.
3. As regras avaliam a medição e a API grava o resultado no PostgreSQL.
4. O site consulta a API e mostra os dados guardados.

O site local usa `http://localhost:8001/api`; o próprio site é servido em `http://localhost:8080`.

## 3. O que o sensor mede — e o que as cores querem dizer

O sensor fica acima da água e mede a **distância até a superfície**. Portanto:

- distância diminuindo = água mais próxima do sensor;
- distância aumentando = água mais distante do sensor.

O sistema **não mostra a profundidade nem o nível absoluto do rio**. Para calcular nível seria necessário conhecer a altura exata de instalação do sensor em relação a uma referência, e esse dado não faz parte da configuração atual.

O operador pode cadastrar três distâncias para cada ponto. Se houver critérios:

- distância maior que o limite de atenção: **Normal** (verde);
- distância menor ou igual ao limite de atenção: **Atenção** (amarelo);
- menor ou igual ao limite de alerta: **Alerta** (laranja);
- menor ou igual ao limite crítico: **Crítico** (vermelho).

Os limites são específicos de cada ponto. O projeto não fornece limites hidrológicos oficiais: eles devem ter uma justificativa e aparecem como **provisórios** até haver referência que os sustente. Sem os três limites, uma leitura atual é classificada como **Normal**, mas a interface informa que não há critérios cadastrados.

## 4. Como iniciar no dia da apresentação

O computador precisa ter o PostgreSQL iniciado, e o projeto precisa já estar preparado. Na pasta principal `fluvisense`, execute:

```powershell
.\iniciar_fluvisense.bat
```

O arquivo inicia a API e o servidor do site em janelas separadas e abre `http://localhost:8080`. **Ele não inicia o PostgreSQL e não conecta um sensor físico.** Também precisa encontrar `api\.venv` e `api\.env` válidos. A documentação da API fica em `http://localhost:8001/docs`.

Se for a primeira execução em um computador, a API, as dependências, o `.env`, o banco, as migrações e a conta do operador precisam ser preparados antes, conforme o [README](../../README.md#como-executar-no-seu-computador). Não conte com isso para fazer pela primeira vez na hora da apresentação.

## 5. Tutorial de uso

### A. Visitante: início e mapa

1. Abra o site em `http://localhost:8080`.
2. Na página inicial, veja o resumo de rios e pontos ativos.
3. Abra **Mapa** para ver os pontos públicos e seus estados.
4. Use as pílulas de rio e o seletor de situação ao mesmo tempo para filtrar a lista e os marcadores. O mapa público mostra somente pontos ativos e o fluxo real; simulações e configurações internas não são publicadas.
5. Na Home, consulte a previsão de chuva para as próximas 24 horas, o pico de probabilidade, o vento e a temperatura. A previsão Open-Meteo classifica o risco meteorológico; se for Alerta ou Crítico, eleva um nível apenas pontos já em Atenção ou acima. O cartão também mostra avisos oficiais do INMET para Palhoça, recebidos via Radar Meteorológico; essa integração é informativa e não altera a situação dos pontos. São fontes externas e podem divergir.

Sem internet, a aplicação local ainda pode funcionar, mas o mapa-base do OpenStreetMap e alguns recursos externos podem não carregar.

### B. Operador: entrar no painel

1. Escolha **Entrar** e informe o e-mail e a senha do operador criado durante a preparação.
2. Na aba **Situação**, a tendência compara a leitura atual com a leitura válida anterior; distância diminuindo indica água subindo. O card meteorológico da Home e do painel mostra previsão e condições atuais da Open-Meteo e não altera a situação dos rios.
3. Use o painel para acessar as seções **Rios e pontos**, **Medições**, **Simulação**, **Ocorrências** e **Auditoria**.
4. Encerre a sessão ao terminar, especialmente num computador compartilhado.

Existe um único operador ativo nesta versão. Após cinco senhas erradas seguidas, o login é bloqueado temporariamente.

### C. Preparar os dados: rio e ponto

1. Em **Rios e pontos**, cadastre primeiro o rio.
2. Cadastre o ponto associado ao rio, com código, nome e localização.
3. Se houver dados confiáveis, preencha os limites de atenção, alerta e crítico na ordem exigida pela tela; mantenha-os provisórios e registre a justificativa enquanto não estiverem confirmados.
4. Configure, quando necessário, a faixa técnica válida, o limite de salto e o prazo para considerar uma leitura desatualizada.
5. Salve e confira o estado do ponto no painel.

Desativar um ponto o retira do mapa e impede novas medições, mas preserva seu histórico. Excluir definitivamente é restrito a pontos sem medições reais e sem ocorrências. Um rio só pode ser excluído quando não tiver pontos ligados a ele.

### D. Registrar uma medição manual

1. Em **Medições**, escolha o ponto.
2. Registre a distância medida em campo e, se necessário, o horário da medição.
3. A API registra a origem como manual e aplica as mesmas regras de validação às medições reais.
4. Consulte o histórico para ver o resultado e a situação atualizada.

Medições manuais contam como dados reais. O horário pode ser omitido; nesse caso, vale o horário em que a API recebeu a medição.

### E. Simular uma situação

1. Abra **Simulação** e selecione o ponto.
2. Escolha o cenário — subida, descida ou oscilação — e informe os valores solicitados.
3. Gere a série e confira a situação simulada no painel.
4. Se precisar, consulte o histórico no modo simulado ou limpe as medições simuladas.

Simulações ajudam a demonstrar as regras sem sensor físico. Elas **não mudam a situação real**, não aparecem no mapa público e não contaminam a referência das medições reais.

### F. Consultar o histórico

Em **Medições**, escolha o ponto e filtre por fluxo real, simulado ou todos. Os botões **24h**, **3d**, **7d** e **30d** filtram o intervalo do gráfico; a tabela continua mostrando as medições carregadas. O histórico apresenta horários, validade e classificação, e permite exportar CSV.

### G. Registrar uma ocorrência de campo

Se o operador observar uma condição que precisa ser registrada, pode abrir uma ocorrência para o ponto, escolher a classificação e informar o motivo. Enquanto estiver aberta, ela prevalece sobre as medições **reais** daquele ponto. Depois de confirmar que a ocorrência terminou, encerre-a; a situação volta a ser calculada pelas medições.

Há no máximo uma ocorrência aberta por ponto. Ocorrências não alteram a situação simulada.

### H. Consultar a auditoria

A seção **Auditoria** registra ações importantes do operador, como alterações em rios e pontos, medições manuais, simulações, ocorrências e geração ou troca de chave do sensor. Ela permite rastrear quem fez a ação e quando; não registra a chave em texto aberto.

### I. Envio por sensor físico

A API possui a rota `POST /api/sensor/medicoes`. O operador gera uma chave na edição do ponto e a configura no dispositivo. O sensor envia o código do ponto, a distância em cm e, opcionalmente, o horário, no cabeçalho `X-Chave-Sensor`.

Exemplo de conteúdo recebido:

```json
{
  "codigo_ponto": "CUB-01",
  "distancia_cm": 248.5,
  "medida_em": "2026-10-21T14:30:00-03:00"
}
```

A chave é específica do ponto; ao gerar outra, a anterior deixa de valer. A rota e o fluxo da API estão implementados, mas o envio de um ESP32 ou de outro sensor físico **não foi validado** nesta versão. Um dispositivo não consegue acessar `localhost` no computador de outra pessoa: para uma demonstração de hardware, seria preciso configurar uma rede/endereço acessível ao sensor e enviar a chave com segurança.

## 6. Como a API trata as medições

Ao receber uma medição, a API confere se o ponto está ativo, se o horário não está mais de cinco minutos no futuro e se a distância é possível conforme os limites técnicos do ponto.

- **Inválida:** por exemplo, distância zero ou fora da faixa técnica. É guardada com o motivo, mas não altera a situação calculada.
- **Suspeita:** distância possível, mas com salto brusco em relação à referência das três últimas medições não inválidas do mesmo fluxo. É guardada e exibida com aviso; não é apagada automaticamente.
- **Válida:** leitura que passou pelas verificações.
- **Sem dado atual:** ainda não há medição aproveitável ou a última leitura ultrapassou o prazo configurado.

Real e simulado têm referências separadas. A API calcula a situação consultada; o site não duplica essa regra. Uma ocorrência aberta prevalece sobre a situação real até ser encerrada.

## 7. Perguntas que podem aparecer na apresentação

**“O sensor já está conectado?”**  
Não nesta versão. A API já oferece a rota autenticada para receber medições, mas não foi validado o envio de um dispositivo físico. Para a demonstração, podem ser usadas medições manuais ou simuladas, deixando a origem clara.

**“O sistema mede o nível do rio?”**  
Não. Mede a distância entre o sensor e a água. Sem a altura de instalação em relação a uma referência, converter isso para nível seria inventar um dado.

**“As cores são alertas oficiais?”**  
Não. São classificações calculadas com critérios configurados por ponto e ainda podem ser provisórias. O sistema não prevê enchentes nem envia alertas oficiais.

**“Uma leitura errada é apagada?”**  
Não. A leitura inválida é preservada com o motivo, mas não muda a situação. Uma suspeita também é preservada e aparece sinalizada para análise.

**“Uma simulação pode alterar o mapa público?”**  
Não. O fluxo simulado é separado e o mapa público usa somente dados reais — medições de sensor ou manuais.

**“O que acontece se parar de chegar dado?”**  
Depois do prazo configurado (15 minutos por padrão), ele aparece como **Sem dado atual**; a interface informa quando a leitura está desatualizada. Prazos personalizados são mantidos; pontos que ainda usavam o antigo padrão de 720 minutos são migrados para 15. A taxa de subida usa as duas leituras aproveitáveis mais recentes do mesmo fluxo; a partir de 15 cm/h, eleva uma classificação quando o ponto tem critérios.

**“A ocorrência é um alerta automático?”**  
Não. É um registro manual do operador baseado numa observação de campo. Enquanto aberta, ela define a situação real do ponto; o operador precisa encerrá-la.

**“Como o sistema protege o envio do sensor?”**  
Cada ponto tem sua própria chave. A API compara a chave recebida com um hash guardado no banco; a chave original é exibida somente quando é gerada.

**“O que foi testado?”**  
A documentação registra 14 testes automatizados da API, executados em SQLite temporário. Eles cobrem login, medições, separação entre dados simulados e reais, atualidade das leituras e classificação, entre outros fluxos. Não cobrem todos os requisitos nem a integração com sensor real. Os resultados mais amplos de execuções anteriores estão identificados como históricos.

## 8. Limites importantes para explicar com honestidade

- Não há integração física validada com ESP32 ou outro sensor.
- Não há previsão de enchentes, alerta oficial, notificações por WhatsApp ou substituição dos órgãos públicos.
- Os critérios de classificação são configurados pelo operador e podem ser provisórios; não representam limites oficiais.
- A aplicação local depende do PostgreSQL iniciado, embora o arquivo `.bat` inicie a API e o site.
- O mapa-base e alguns recursos da interface dependem de internet. O card de clima consulta a Open-Meteo e os avisos do INMET via Radar Meteorológico; são dados externos, podem divergir e não são medições do sensor do rio.
- Os testes automatizados verificam apenas parte do sistema; consulte [Validação](05-validacao.md) para o escopo exato.

## 9. Resumo para memorizar

> “O FluviSense acompanha pontos de rios por meio da distância entre um sensor acima da água e a superfície. A API registra e valida as medições, o PostgreSQL mantém o histórico e o site mostra a situação no mapa e no painel. O sistema separa dados reais de simulações, sinaliza leituras inválidas, suspeitas ou antigas e permite registrar observações de campo. Nesta versão, a API está preparada para receber dados de sensor, mas a integração física ainda não foi validada. O projeto é complementar e não substitui alertas oficiais.”
