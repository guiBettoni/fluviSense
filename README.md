# FluviSense

Rede de leitura de rios em Palhoça/SC.

Em cada ponto, um sensor instalado **acima** da água mede a distância até a superfície do rio. O FluviSense:

- registra essas medições;
- confere se cada leitura é válida;
- mostra a situação de cada ponto num mapa público e num painel do operador;
- guarda o histórico.

A ideia é ampliar a quantidade de pontos acompanhados na cidade e servir de apoio aos órgãos de monitoramento hidrológico, que trabalham com poucas estações por município.

> O FluviSense não emite alertas oficiais. As cores dos pontos seguem critérios definidos pelo operador para cada ponto.

## Organização das pastas

```
FluviSense - Projeto Integrador/
├── README.md               este arquivo
├── api/                    servidor (Python + FastAPI + PostgreSQL)
│   ├── app/                rotas, regras, tabelas e validações
│   ├── migrations/         criação e atualização do banco, em SQL (001 a 006)
│   ├── scripts/            migrar.py (cria/atualiza o banco) e criar_operador.py
│   └── tests/              testes automáticos da API
├── site/                   interface (HTML, CSS e JavaScript)
│   ├── index.html          páginas: início, mapa, login e painel
│   ├── css/  js/  imagens/
│   └── tests/              teste da interface no navegador
├── documentos/
│   ├── gerar_diagramas.py  gera os diagramas PNG a partir de tecnico/
│   ├── entrega/            Documento de Requisitos e Documento de Projeto (Word)
│   └── tecnico/            documentação técnica (a fonte), diagramas e capturas de tela
└── .github/workflows/      testes automáticos no GitHub
```

## Tecnologias

| Parte | Tecnologia |
|---|---|
| API | Python 3.11 ou mais novo (testado com 3.11, 3.12 e 3.13), FastAPI, SQLAlchemy 2, Pydantic 2 |
| Banco | PostgreSQL local (testado com PostgreSQL 16) |
| Site | HTML, CSS e JavaScript, sem etapa de compilação. Visual no estilo Microsoft Fluent 2, com tema claro e escuro. Mapa com Leaflet |
| Testes | pytest (API) e Playwright (interface) |

## Como executar no seu computador

Pré-requisitos: Python 3.11 ou mais novo e PostgreSQL instalado no computador.

### 1. Preparar a API (só na primeira vez)

No terminal, dentro da pasta do projeto:

```bash
cd api
python -m venv .venv
.venv\Scripts\activate              # no Mac/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
copy .env.example .env              # no Mac/Linux: cp .env.example .env
```

Abra o arquivo `api/.env` e preencha:

- `DATABASE_URL`: use um usuário dedicado ao projeto, por exemplo `fluvisense_app`, e escolha uma senha local. O nome do banco deve ser `fluvisense`.
- `JWT_SECRET_KEY`: um texto aleatório com pelo menos 32 caracteres. Para gerar um, rode:

  ```bash
  python -c "import secrets; print(secrets.token_urlsafe(48))"
  ```

  **Sem esse valor, a API não liga, de propósito.**

Depois, crie o usuário PostgreSQL e o banco local pelo script; ele pedirá no terminal o usuário e a senha de administrador do PostgreSQL. A senha não aparece na tela e não é salva:

```bash
python scripts/criar_banco.py
python scripts/migrar.py
python scripts/criar_operador.py --email voce@exemplo.com --nome "Seu nome"
```

O script cria o usuário da aplicação se ele ainda não existir e cria o banco `fluvisense` se ainda não existir. Ele não altera usuários já existentes nem apaga bancos. Se o usuário escolhido em `DATABASE_URL` já existir com outra senha, use um nome novo e dedicado para evitar alterar outros projetos locais.

### 2. Iniciar o FluviSense

Depois de preparar o banco e criar o operador, execute `iniciar_fluvisense.bat` na pasta principal do projeto. Ele abre a API e o site em janelas separadas e abre o navegador em http://localhost:8080. Feche as duas janelas para encerrar. A documentação da API fica em http://localhost:8001/docs.

## Testes

Na pasta `api`, com o ambiente ativado:

```bash
pytest                       # 14 testes da API, em SQLite temporário
```

A suíte atual reúne 14 testes em dois arquivos. Ela cobre login e bloqueio, rota protegida, medições válidas e inválidas, separação entre dados simulados e reais, preservação do histórico, proteções do script de criação e regras de atualidade e classificação. Não cobre todos os requisitos nem testa sensores ou rios reais. Resultados de uma suíte mais ampla executada anteriormente estão registrados como históricos em `documentos/tecnico/05-validacao.md`.

Teste da interface (opcional). Ele grava rios, pontos e medições de teste, então use um banco **só para testes**, nunca o de produção:

1. Instale com `pip install playwright` e depois `playwright install chromium`.
2. Aponte o `DATABASE_URL` do `api/.env` para o banco de testes e, na pasta `api`, rode `python scripts/migrar.py` e `python scripts/criar_operador.py` (como no passo 1).
3. Ligue a API e o site (passos 2 e 3 acima).
4. Na pasta do projeto, informe o operador e rode:

   ```bash
   set FLUVISENSE_E2E_EMAIL=op@exemplo.com        # Mac/Linux: export ...
   set FLUVISENSE_E2E_PASSWORD=senha-do-operador
   python site/tests/test_interface.py resultado
   ```

As capturas de cada etapa ficam em `resultado/capturas`. Se o site não estiver em `http://localhost:8080`, informe o endereço em `FLUVISENSE_E2E_URL`. O teste usa nomes diferentes a cada execução e pode ser repetido no mesmo banco.

No GitHub, os testes rodam sozinhos a cada envio (`.github/workflows/testes.yml`).

## Uso local

O site, a API e o banco de dados são executados no seu computador; o projeto não depende de uma API ou banco hospedado. A configuração do site aponta para a API local em `http://localhost:8001/api`.

O mapa carrega as imagens de ruas do OpenStreetMap e o VLibras carrega o recurso oficial pela internet. Esses recursos externos não recebem os dados do banco, mas precisam de conexão com a internet para aparecer.

## Sensor enviando medições

1. No painel, abra o ponto em **Rios e pontos → Editar → Gerar chave do sensor**. A chave aparece uma única vez.
2. O dispositivo envia:

```bash
curl -X POST https://SUA-API/api/sensor/medicoes \
  -H "Content-Type: application/json" -H "X-Chave-Sensor: CHAVE_DO_PONTO" \
  -d '{"codigo_ponto": "CUB-01", "distancia_cm": 248.5, "medida_em": "2026-10-21T14:30:00-03:00"}'
```

A chave só vale para o próprio ponto. Sem `medida_em`, vale o horário de recebimento.

## Documentação

| Documento | Para quê |
|---|---|
| `documentos/entrega/` | Documento de Requisitos e Documento de Projeto em Word, para a faculdade, no formato dos documentos do PI I |
| [Visão e escopo](documentos/tecnico/01-visao-e-escopo.md) | Problema, objetivo e o que o sistema faz |
| [Requisitos](documentos/tecnico/02-requisitos.md) | Requisitos, regras e critérios de aceitação ligados aos testes |
| [Arquitetura e dados](documentos/tecnico/03-arquitetura-e-dados.md) | Componentes, banco, diagramas e rotas da API |
| [Decisões](documentos/tecnico/04-decisoes.md) | Por que cada escolha foi feita |
| [Validação](documentos/tecnico/05-validacao.md) | Testes executados e resultados |
| [Guia de estudo e uso](documentos/tecnico/06-guia-de-estudo-e-uso.md) | Explicação do sistema, tutorial das telas e respostas para a apresentação |

### Atualizar os documentos Word e os diagramas

Os documentos de `documentos/entrega/` são editados direto no Word (decisão [D21](documentos/tecnico/04-decisoes.md#d21)). Quando algo mudar no sistema, atualize primeiro a documentação técnica (`documentos/tecnico/`) e depois o trecho correspondente no Word.

Os PNG de `documentos/tecnico/diagramas/` são gerados a partir dos diagramas em texto de `documentos/tecnico/03-arquitetura-e-dados.md`. Depois de mudar um diagrama, rode, na pasta do projeto:

```bash
python documentos/gerar_diagramas.py
```

O script precisa do Mermaid CLI (`npm install -g @mermaid-js/mermaid-cli`) e do Playwright (`pip install playwright` e `playwright install chromium`). Essas ferramentas só são necessárias para gerar os diagramas, não para rodar o sistema. Depois, troque a imagem no documento Word, se ela aparecer lá.
