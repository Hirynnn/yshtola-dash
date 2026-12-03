# Yshtola Dash

Dashboard interativo para consultar e comparar dados reais do mercado de Final Fantasy XIV. Inspirado no olhar erudito de Y'shtola sobre Eorzea, o projeto reúne preços, anúncios e vendas em uma interface de arquivo astral. O frontend Angular conversa com uma API FastAPI, que integra a Universalis para dados de mercado e a XIVAPI v2 para busca e informações dos itens.

A identidade visual usa uma paleta violeta e dourada, sigilos e referências originais ao universo do jogo. O repositório não inclui um retrato oficial de Y'shtola: não foi possível confirmar uma licença que permita redistribuir a arte da personagem junto ao projeto.

> Os valores mostrados dependem das respostas das APIs externas e podem mudar entre consultas. O projeto não apresenta dados de demonstração como se fossem reais. A Universalis não oferece um ranking global de todos os itens; os rankings do dashboard ficam restritos aos itens adicionados à análise.

## Demonstração

Capturas feitas com a aplicação local em funcionamento e respostas reais das APIs. Os valores do mercado são apenas o retrato do momento da captura e podem variar entre consultas.

### Visão geral do mercado

![Visão geral do Yshtola Dash com filtros, indicadores e gráfico de atividade](docs/screenshots/01-visao-geral.png)

### Gráficos de atividade e comparação

![Gráficos do Yshtola Dash com histórico de vendas, comparação entre Worlds e distribuição de anúncios](docs/screenshots/02-graficos-mercado.png)

## O que é possível fazer

- Pesquisar itens por nome ou ID e ver sugestões com ícones.
- Filtrar o mercado por região, Data Center e World.
- Adicionar até 25 itens à análise.
- Consultar menor preço, média dos preços, anúncios e unidades vendidas.
- Visualizar histórico de vendas, comparação entre Worlds, distribuição de anúncios e ranking entre os itens selecionados.
- Alterar o período dos gráficos, selecionar Worlds para comparação, filtrar e ordenar a tabela e atualizar os dados manualmente.
- Usar o layout em desktop e em telas menores.

## Tecnologias e arquitetura

- **Frontend:** Angular standalone, TypeScript, Signals, RxJS, Tailwind CSS e Apache ECharts.
- **Backend:** Python, FastAPI, Pydantic e HTTPX assíncrono.
- **Dados de mercado:** [Universalis API v2](https://docs.universalis.app/).
- **Busca e dados de itens:** [XIVAPI v2](https://v2.xivapi.com/api/docs).
- **Cache:** TTL temporário em memória; não é mantida uma cópia permanente do mercado.

```text
Navegador
  └── Angular :4200
        └── /api (proxy de desenvolvimento)
              └── FastAPI :8000
                    ├── Universalis — mercado, Worlds e Data Centers
                    └── XIVAPI — busca e informações dos itens
```

## Requisitos

- Python 3.11 ou superior
- Node.js 22.22.3 ou superior e npm
- Docker e Docker Compose (opcional, para execução em contêineres)

## Executar localmente no Windows

Abra dois terminais na raiz do repositório. O backend deve estar iniciado antes de usar a interface.

### 1. Preparar e iniciar a API

No primeiro terminal:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
```

Confirme que a documentação da API abre em <http://localhost:8000/docs>.

### 2. Preparar e iniciar o frontend

No segundo terminal, a partir da raiz do repositório:

```powershell
cd frontend
npm ci
npm start
```

Abra <http://localhost:4200>. O servidor Angular encaminha as chamadas `/api` para `http://localhost:8000`.

### 3. Explorar o mercado

1. Digite o nome ou o ID de um item no campo de busca. Por exemplo, `Hi-Potion`.
2. Selecione um resultado para carregar os dados de mercado.
3. Ajuste Região, Data Center e World nos filtros superiores.
4. Pesquise outros itens para adicioná-los à análise e comparar os resultados.
5. Selecione Worlds e período nos controles dos gráficos.
6. Use os cabeçalhos da tabela para ordenar, o campo de filtro para localizar itens e o botão de atualização para consultar os dados novamente.

Se uma API externa estiver indisponível, a interface apresenta o erro recebido em vez de substituir os dados por valores fictícios.

## Executar com Docker Compose

Na raiz do repositório:

```powershell
docker compose up --build
```

- Dashboard: <http://localhost:4200>
- API e Swagger: <http://localhost:8000/docs>

Para encerrar os contêineres, use `Ctrl+C` e depois:

```powershell
docker compose down
```

## Endpoints da API

Todos os endpoints são somente leitura (`GET`).

| Endpoint | Descrição |
|---|---|
| `/api/items/search?q=Potion` | Busca itens por nome ou ID. |
| `/api/items/{item_id}` | Retorna informações de um item. |
| `/api/market/{item_id}/{world}` | Consulta anúncios e vendas recentes para um World ou Data Center. |
| `/api/market/{item_id}/compare?worlds=Jenova&worlds=Faerie` | Compara o mesmo item em Worlds selecionados. |
| `/api/market/{item_id}/history?world=Jenova` | Consulta o histórico recente de vendas. |
| `/api/dashboard?world=Jenova&item_ids=4551&active_item_id=4551` | Calcula indicadores para os itens consultados e detalha o item ativo. |
| `/api/worlds` | Lista Worlds disponíveis. |
| `/api/datacenters` | Lista Data Centers disponíveis. |

O dashboard aceita até 25 IDs de item. As respostas de mercado limitam os anúncios a até 1.000 e o histórico a até 100 registros por item. No endpoint do dashboard, os registros detalhados são carregados para o item ativo.

## Cache e configuração

- `CACHE_TTL_SECONDS`: duração do cache em segundos; padrão `60`.
- `CORS_ORIGINS`: origens permitidas pelo backend, separadas por vírgula. O padrão permite `http://localhost:4200` e `http://127.0.0.1:4200`.
- `refresh=true`: ignora o cache nas consultas de mercado.

O cache fica na memória do processo do backend e não substitui a fonte Universalis. Reiniciar a API limpa esse cache temporário.

## Verificações

### Testes automatizados do backend

Com o terminal dentro da pasta `backend` e o ambiente virtual ativado:

```powershell
python -m unittest discover -s tests
```

Resultado verificado: **6 testes aprovados**.

### Build de produção do frontend

Com o terminal dentro da pasta `frontend`:

```powershell
npm ci
npm run build
```

Resultado verificado: **build Angular concluído sem erros**.

### Teste funcional integrado

Na validação local, a busca de `Hi-Potion` retornou 12 sugestões; ao selecionar `Potion` (ID 4551), a interface carregou quatro indicadores, quatro gráficos e uma linha de mercado para o World selecionado. A API de busca respondeu HTTP 200. Os dados e a quantidade de resultados podem variar conforme as APIs externas.

## Estrutura do repositório

```text
backend/
  app/                 API FastAPI, clientes externos, modelos e cache
  tests/               Testes automatizados do backend
frontend/
  src/app/             Interface Angular, componentes e serviços
docs/
  screenshots/         Capturas da aplicação local em funcionamento
docker-compose.yml     Execução dos serviços em contêineres
README.md              Guia do projeto
```

## Projetos relacionados

- [Chatbot FFXIV](https://github.com/Hirynnn/chatbot-ffxiv)
- [Ado of Light](https://github.com/Hirynnn/ado-of-light)

## Referências

- [Documentação da Universalis](https://docs.universalis.app/)
- [Worlds da Universalis](https://universalis.app/api/v2/worlds)
- [Data Centers da Universalis](https://universalis.app/api/v2/data-centers)
- [Documentação da XIVAPI v2](https://v2.xivapi.com/api/docs)
