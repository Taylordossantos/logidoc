import { z } from "zod";

/**
 * Schemas dos dados extraídos.
 *
 * Duas responsabilidades:
 * 1. Gerar o JSON Schema enviado ao modelo (saída estruturada).
 * 2. Validar e normalizar a resposta do modelo.
 *
 * Os campos são quase todos opcionais de propósito: se o modelo não
 * conseguir ler um campo, a extração não falha inteira. Quem decide se um
 * campo ausente é problema são as regras de negócio (validation/rules.ts),
 * que transformam isso em pendência para revisão humana.
 */

// ---------- normalizadores ----------

/** "R$ 1.234,56" | "1234.56" | 1234.56 -> 1234.56 */
export function parseMoney(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const cleaned = value.replace(/[^\d,.-]/g, "");
  if (cleaned === "") return null;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : value;
}

/** "05/03/2026" | "2026-03-05" | "2026-03-05T10:00:00" -> "2026-03-05" */
export function parseDate(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const br = value.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : value;
}

/** Mantém só dígitos e letras (CNPJ, CPF, chave, NCM...). */
function parseCode(value: unknown): unknown {
  return typeof value === "string"
    ? value.replace(/[^0-9a-zA-Z]/g, "").toUpperCase()
    : value;
}

const money = (description: string) =>
  z.preprocess(parseMoney, z.number().nullish()).describe(description);
const quantity = (description: string) =>
  z.preprocess(parseMoney, z.number().nullish()).describe(description);
const date = (description: string) =>
  z
    .preprocess(
      parseDate,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullish(),
    )
    .describe(`${description} (formato AAAA-MM-DD)`);
const code = (description: string) =>
  z.preprocess(parseCode, z.string().nullish()).describe(description);
const text = (description: string) => z.string().nullish().describe(description);

// ---------- partes comuns ----------

const Endereco = {
  municipio: text("Município"),
  uf: z.string().length(2).nullish().describe("UF com 2 letras, ex.: MG"),
};

const Empresa = z.object({
  razaoSocial: text("Razão social ou nome"),
  cnpj: code("CNPJ, apenas dígitos/letras"),
  inscricaoEstadual: text("Inscrição estadual"),
  ...Endereco,
});

const Parte = z.object({
  nome: text("Nome ou razão social"),
  cpfCnpj: code("CPF ou CNPJ, apenas dígitos/letras"),
  ...Endereco,
});

const Local = z.object(Endereco);

// ---------- DANFE (NF-e, modelo 55) ----------

export const ItemDanfeSchema = z.object({
  codigo: text("Código do produto"),
  descricao: text("Descrição do produto"),
  ncm: code("NCM (8 dígitos)"),
  cfop: code("CFOP (4 dígitos)"),
  unidade: text("Unidade comercial, ex.: UN, KG, SC"),
  quantidade: quantity("Quantidade"),
  valorUnitario: money("Valor unitário"),
  valorTotal: money("Valor total do item"),
});

export const DanfeSchema = z.object({
  chaveAcesso: code("Chave de acesso com 44 dígitos"),
  numero: code("Número da NF-e"),
  serie: code("Série"),
  dataEmissao: date("Data de emissão"),
  naturezaOperacao: text("Natureza da operação"),
  emitente: Empresa.nullish(),
  destinatario: Parte.nullish(),
  itens: z.array(ItemDanfeSchema).default([]),
  totais: z
    .object({
      valorProdutos: money("Valor total dos produtos"),
      valorFrete: money("Valor do frete"),
      valorSeguro: money("Valor do seguro"),
      valorDesconto: money("Valor do desconto"),
      valorOutrasDespesas: money("Outras despesas acessórias"),
      valorIpi: money("Valor do IPI"),
      valorIcmsSt: money("Valor do ICMS substituição tributária"),
      valorIcms: money("Valor do ICMS"),
      valorTotalNota: money("Valor total da nota"),
    })
    .nullish(),
  transporte: z
    .object({
      modalidadeFrete: text("Modalidade do frete, ex.: 0 - Emitente"),
      transportadora: text("Razão social da transportadora"),
      cnpjTransportadora: code("CNPJ da transportadora"),
      placa: code("Placa do veículo"),
      quantidadeVolumes: quantity("Quantidade de volumes"),
      pesoBruto: quantity("Peso bruto em kg"),
      pesoLiquido: quantity("Peso líquido em kg"),
    })
    .nullish(),
});

// ---------- DACTE (CT-e, modelo 57) ----------

export const CteSchema = z.object({
  chaveAcesso: code("Chave de acesso com 44 dígitos"),
  numero: code("Número do CT-e"),
  serie: code("Série"),
  dataEmissao: date("Data de emissão"),
  cfop: code("CFOP (4 dígitos)"),
  modal: text("Modal, ex.: Rodoviário"),
  emitente: Empresa.nullish().describe("Transportadora emitente do CT-e"),
  remetente: Parte.nullish(),
  destinatario: Parte.nullish(),
  tomador: Parte.nullish().describe("Tomador do serviço"),
  inicioPrestacao: Local.nullish(),
  fimPrestacao: Local.nullish(),
  valores: z
    .object({
      valorPrestacao: money("Valor total da prestação do serviço"),
      valorReceber: money("Valor a receber"),
      valorCarga: money("Valor total da carga"),
      valorIcms: money("Valor do ICMS"),
    })
    .nullish(),
  carga: z
    .object({
      produtoPredominante: text("Produto predominante"),
      pesoBruto: quantity("Peso bruto em kg"),
      quantidadeVolumes: quantity("Quantidade de volumes"),
    })
    .nullish(),
  documentosOriginarios: z
    .array(code("Chave de acesso de NF-e transportada"))
    .default([])
    .describe("Chaves das NF-e transportadas"),
});

// ---------- resposta completa do modelo ----------

export const DOC_TYPES = ["danfe", "cte", "desconhecido"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const ExtractionSchema = z.object({
  tipoDocumento: z
    .enum(DOC_TYPES)
    .describe("danfe para NF-e, cte para DACTE/CT-e, desconhecido para outros"),
  danfe: DanfeSchema.nullish().describe("Preencher somente se tipoDocumento = danfe"),
  cte: CteSchema.nullish().describe("Preencher somente se tipoDocumento = cte"),
});

export type Danfe = z.infer<typeof DanfeSchema>;
export type Cte = z.infer<typeof CteSchema>;
export type Extraction = z.infer<typeof ExtractionSchema>;

/** JSON Schema enviado ao modelo para forçar a saída estruturada. */
export const extractionJsonSchema = (() => {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(ExtractionSchema) as Record<
    string,
    unknown
  >;
  return schema;
})();
