# LogiDoc

[![CI](https://github.com/Taylordossantos/logidoc/actions/workflows/ci.yml/badge.svg)](https://github.com/Taylordossantos/logidoc/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Gemini](https://img.shields.io/badge/IA-Gemini-8E75B2?logo=googlegemini&logoColor=white)

Extração de dados de **DANFE (NF-e)** e **DACTE (CT-e)** com IA, com **conferência automática** e **revisão humana**.

Você envia o PDF ou a foto do documento, o Gemini lê os campos e devolve um JSON estruturado, e regras determinísticas conferem o que foi lido: dígito verificador da chave de acesso, CNPJs, número e série contra a chave, soma dos itens. O que não fecha vai para revisão, com o erro apontado no próprio campo.

![Tela de revisão: documento original ao lado dos campos extraídos, com os erros destacados](docs/revisao.png)

## Por que este projeto

Trabalho como conferente de pátio em um armazém de café, onde nota fiscal e CT-e passam pela mão o dia inteiro. Digitar esses dados é lento e erros de leitura (um dígito trocado no número da nota, uma vírgula no lugar errado) só aparecem lá na frente.

A IA resolve a leitura, mas **modelos de linguagem também erram**, e erram com confiança. Por isso o LogiDoc não confia na resposta do modelo: confere cada extração com informações que não dependem dele.

## Como funciona

```mermaid
flowchart LR
    A[PDF ou foto] --> B{Tipo real<br/>pelos bytes}
    B -->|PDF / PNG / JPG / WEBP| C[Gemini<br/>saída estruturada]
    B -->|outro| X[400]
    C --> D{Segue o<br/>schema Zod?}
    D -->|não| E[status: erro]
    D -->|sim| F[Regras de<br/>consistência]
    F -->|sem erros| G[status: conferido]
    F -->|com erros| H[status: revisar]
    H --> I[Revisão humana] --> F
```

1. **Upload**: o tipo do arquivo é identificado pelos primeiros bytes (_magic numbers_), não pela extensão.
2. **Extração**: o arquivo vai inline para o Gemini, com temperatura 0 e um JSON Schema gerado a partir dos schemas Zod. O modelo é obrigado a responder nesse formato.
3. **Validação de formato**: a resposta passa pelo Zod, que também normaliza `"R$ 1.234,56"`, `05/03/2026` e CNPJ com máscara.
4. **Regras de negócio**: conferem o conteúdo (lista abaixo). Erros mandam o documento para revisão; avisos só sinalizam.
5. **Revisão**: a pessoa corrige na tela, ao lado do original, e as regras rodam de novo. O documento só vira "revisado" quando não sobra nenhum erro.

Toda chamada à IA fica registrada (modelo, latência, tokens, sucesso ou falha), e a tela inicial mostra a latência média e o p95.

### O que é conferido

| Regra                                                                | Exemplo de erro que pega                  |
| -------------------------------------------------------------------- | ----------------------------------------- |
| Dígito verificador da chave de acesso (módulo 11)                    | um dígito lido errado nos 44 da chave     |
| Modelo na chave (55 = NF-e, 57 = CT-e)                               | chave de NF-e no campo do CT-e            |
| CNPJ do emitente, número, série e mês/ano **contra a chave**         | `48231` lido no lugar de `48213`          |
| Dígitos verificadores de CNPJ e CPF, inclusive **CNPJ alfanumérico** | CNPJ com um dígito trocado                |
| Soma dos itens = total dos produtos                                  | `13.004,00` lido no lugar de `130.040,00` |
| Quantidade × valor unitário = total do item                          | vírgula fora do lugar em um item          |
| Produtos + frete + seguro + IPI + ST − desconto = total da nota      | desconto que não foi lido                 |
| Chaves das NF-e transportadas (no CT-e)                              | chave incompleta                          |
| Formato de NCM e CFOP, peso líquido ≤ bruto, data no futuro          | avisos para conferir                      |

A chave de acesso é o ponto-chave do projeto: ela carrega UF, mês de emissão, CNPJ do emitente, modelo, série e número, e tem um dígito verificador. Com ela dá para conferir boa parte da leitura sem depender da IA.

## Telas

| Lista com situação de cada documento   | Depois da revisão                        | Celular                                 |
| -------------------------------------- | ---------------------------------------- | --------------------------------------- |
| ![Lista de documentos](docs/lista.png) | ![Documento revisado](docs/revisado.png) | ![Revisão no celular](docs/celular.png) |

## Stack

- **API**: Node.js 22, TypeScript, Express 5, Zod, PostgreSQL (`pg`, SQL puro com migrations)
- **IA**: Gemini via `@google/genai`, com saída estruturada (JSON Schema)
- **Front**: React 19, React Router, Vite, Tailwind CSS v4
- **Qualidade**: Vitest + Supertest (59 testes, com PostgreSQL real nos de API), ESLint, Prettier
- **Infra**: Docker multi-stage, GitHub Actions, Railway

## Decisões técnicas

**Schema permissivo, regras rígidas.** Quase todos os campos do schema são opcionais. Se o modelo não conseguir ler a placa do veículo, a extração não falha inteira: a ausência vira uma pendência e quem decide se ela bloqueia são as regras. Separar "o JSON tem o formato certo?" (Zod) de "os dados fazem sentido?" (regras) deixa cada parte simples e testável.

**Um schema, duas funções.** Os schemas Zod geram o JSON Schema enviado ao Gemini (`z.toJSONSchema`) e validam a resposta. Com uma fonte única de verdade, o formato pedido ao modelo e o formato aceito pela API nunca divergem.

**Provedor de IA trocável.** O serviço depende só da interface `AiProvider`. O `GeminiProvider` trata as novas tentativas (429/5xx, com backoff) e o timeout; o `MockProvider` devolve os documentos de exemplo, o que permite rodar a demo e os testes sem chave de API.

**Avaliação em vez de "parece que funciona".** `npm run eval` mede a acurácia campo a campo contra um gabarito, o que permite comparar modelos e prompts com números.

**Documentos de teste reproduzíveis.** Os PDFs de exemplo são gerados por script (`npm run samples`) a partir de JSONs com CNPJs e chaves de acesso matematicamente válidos, mas de empresas fictícias e com a marca "sem valor fiscal".

**Arquivo no banco.** O arquivo original fica em uma coluna `bytea`. Para o volume de um projeto como este, isso simplifica o deploy (um serviço e um banco) e mantém arquivo e dados sempre consistentes. Com volume maior, o próximo passo seria um storage de objetos (S3/R2).

## Como rodar

Pré-requisitos: Node.js 22 e Docker (para o PostgreSQL).

```bash
git clone https://github.com/Taylordossantos/logidoc.git
cd logidoc
npm install
cp .env.example .env          # coloque sua GEMINI_API_KEY (ou use AI_PROVIDER=mock)
docker compose up -d          # PostgreSQL na porta 5432
npm run migrate -w server
npm run dev                   # API em :3000 e front em :5173
```

A chave do Gemini é gerada no [Google AI Studio](https://aistudio.google.com/apikey). Sem chave, use `AI_PROVIDER=mock`: a demo funciona com os documentos de exemplo.

| Comando                              | O que faz                                |
| ------------------------------------ | ---------------------------------------- |
| `npm run dev`                        | API e front em modo de desenvolvimento   |
| `npm test`                           | testes (precisa do PostgreSQL rodando)   |
| `npm run eval -w server`             | acurácia da IA nos documentos de exemplo |
| `npm run samples -w server`          | gera de novo os PDFs de exemplo          |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript                      |
| `npm run build`                      | build de produção do front e da API      |

### Avaliação da IA

```bash
GEMINI_API_KEY=... npm run eval -w server
npm run eval -w server -- --model gemini-3.5-flash-lite   # comparar modelos
```

A saída mostra a acurácia por documento, os campos que o modelo errou, quantos erros as regras acusaram, o tempo e os tokens de cada chamada.

## API

| Método   | Rota                                          | Descrição                                              |
| -------- | --------------------------------------------- | ------------------------------------------------------ |
| `POST`   | `/api/documents`                              | envia um arquivo (`multipart/form-data`, campo `file`) |
| `GET`    | `/api/documents?status=&tipo=&limit=&offset=` | lista com filtros e paginação                          |
| `GET`    | `/api/documents/:id`                          | detalhe com histórico de extrações                     |
| `GET`    | `/api/documents/:id/file`                     | arquivo original                                       |
| `PATCH`  | `/api/documents/:id`                          | revisão humana (`{ "data": { ... } }`)                 |
| `POST`   | `/api/documents/:id/reprocess`                | lê de novo com a IA                                    |
| `DELETE` | `/api/documents/:id`                          | exclui                                                 |
| `GET`    | `/api/stats`                                  | contagem por situação, latência média/p95 e tokens     |
| `GET`    | `/api/health`                                 | saúde da API e do banco                                |

## Deploy no Railway

1. Crie um projeto no Railway a partir deste repositório. O `railway.json` já aponta para o `Dockerfile` e para o health check.
2. Adicione um banco **PostgreSQL** ao projeto.
3. No serviço da aplicação, configure as variáveis: `DATABASE_URL` (referência ao banco), `GEMINI_API_KEY` e, se quiser, `GEMINI_MODEL`.
4. As migrations rodam sozinhas quando a aplicação inicia.

## Próximos passos

- Ler o XML da NF-e quando ele estiver disponível (é a fonte oficial; a IA fica para papel e foto)
- Vincular automaticamente o CT-e às NF-e transportadas que já estão no sistema
- Fila de processamento para lotes grandes
- Autenticação e separação por empresa

## Autor

**Taylor dos Santos**: [taylordossantos.com.br](https://taylordossantos.com.br) · [GitHub](https://github.com/Taylordossantos)

## Licença

[MIT](LICENSE)
