export type FieldKind = "text" | "money" | "qty" | "date" | "code" | "uf";

export interface Field {
  path: string;
  label: string;
  kind?: FieldKind;
  /** Quantas colunas (de 4) o campo ocupa. */
  span?: 1 | 2 | 3 | 4;
}

export interface Section {
  title: string;
  fields?: Field[];
  /** Seções especiais renderizadas de outro jeito. */
  special?: "itens" | "documentosOriginarios";
}

/**
 * Campos de uma empresa/pessoa. Cada linha da grade soma 4 colunas,
 * para não sobrar espaço vazio.
 */
const empresa = (
  prefix: string,
  opts: { pessoa?: boolean; ie?: boolean } = {},
): Field[] => [
  {
    path: `${prefix}.${opts.pessoa ? "nome" : "razaoSocial"}`,
    label: opts.pessoa ? "Nome / razão social" : "Razão social",
    span: 3,
  },
  {
    path: `${prefix}.${opts.pessoa ? "cpfCnpj" : "cnpj"}`,
    label: opts.pessoa ? "CPF / CNPJ" : "CNPJ",
    kind: "code",
  },
  ...(opts.ie
    ? [
        {
          path: `${prefix}.inscricaoEstadual`,
          label: "Inscrição estadual",
          kind: "code",
        } as Field,
      ]
    : []),
  { path: `${prefix}.municipio`, label: "Município", span: opts.ie ? 2 : 3 },
  { path: `${prefix}.uf`, label: "UF", kind: "uf" },
];

export const DANFE_SECTIONS: Section[] = [
  {
    title: "Identificação",
    fields: [
      { path: "chaveAcesso", label: "Chave de acesso", kind: "code", span: 4 },
      { path: "numero", label: "Número", kind: "code" },
      { path: "serie", label: "Série", kind: "code" },
      { path: "dataEmissao", label: "Emissão", kind: "date", span: 2 },
      { path: "naturezaOperacao", label: "Natureza da operação", span: 4 },
    ],
  },
  {
    title: "Emitente",
    fields: empresa("emitente", { ie: true }),
  },
  { title: "Destinatário", fields: empresa("destinatario", { pessoa: true }) },
  { title: "Produtos", special: "itens" },
  {
    title: "Totais",
    fields: [
      { path: "totais.valorProdutos", label: "Produtos", kind: "money" },
      { path: "totais.valorFrete", label: "Frete", kind: "money" },
      { path: "totais.valorSeguro", label: "Seguro", kind: "money" },
      { path: "totais.valorDesconto", label: "Desconto", kind: "money" },
      { path: "totais.valorOutrasDespesas", label: "Outras despesas", kind: "money" },
      { path: "totais.valorIpi", label: "IPI", kind: "money" },
      { path: "totais.valorIcmsSt", label: "ICMS ST", kind: "money" },
      { path: "totais.valorIcms", label: "ICMS", kind: "money" },
      { path: "totais.valorTotalNota", label: "Total da nota", kind: "money", span: 4 },
    ],
  },
  {
    title: "Transporte",
    fields: [
      { path: "transporte.transportadora", label: "Transportadora", span: 3 },
      { path: "transporte.cnpjTransportadora", label: "CNPJ", kind: "code" },
      { path: "transporte.modalidadeFrete", label: "Modalidade do frete", span: 2 },
      { path: "transporte.placa", label: "Placa", kind: "code" },
      { path: "transporte.quantidadeVolumes", label: "Volumes", kind: "qty" },
      { path: "transporte.pesoBruto", label: "Peso bruto (kg)", kind: "qty", span: 2 },
      {
        path: "transporte.pesoLiquido",
        label: "Peso líquido (kg)",
        kind: "qty",
        span: 2,
      },
    ],
  },
];

export const CTE_SECTIONS: Section[] = [
  {
    title: "Identificação",
    fields: [
      { path: "chaveAcesso", label: "Chave de acesso", kind: "code", span: 4 },
      { path: "numero", label: "Número", kind: "code" },
      { path: "serie", label: "Série", kind: "code" },
      { path: "dataEmissao", label: "Emissão", kind: "date" },
      { path: "cfop", label: "CFOP", kind: "code" },
      { path: "modal", label: "Modal", span: 4 },
    ],
  },
  { title: "Transportadora (emitente)", fields: empresa("emitente", { ie: true }) },
  { title: "Remetente", fields: empresa("remetente", { pessoa: true }) },
  { title: "Destinatário", fields: empresa("destinatario", { pessoa: true }) },
  { title: "Tomador do serviço", fields: empresa("tomador", { pessoa: true }) },
  {
    title: "Percurso",
    fields: [
      { path: "inicioPrestacao.municipio", label: "Início: município", span: 3 },
      { path: "inicioPrestacao.uf", label: "UF", kind: "uf" },
      { path: "fimPrestacao.municipio", label: "Fim: município", span: 3 },
      { path: "fimPrestacao.uf", label: "UF", kind: "uf" },
    ],
  },
  {
    title: "Valores e carga",
    fields: [
      {
        path: "valores.valorPrestacao",
        label: "Valor da prestação",
        kind: "money",
        span: 2,
      },
      { path: "valores.valorReceber", label: "Valor a receber", kind: "money", span: 2 },
      { path: "valores.valorCarga", label: "Valor da carga", kind: "money", span: 2 },
      { path: "valores.valorIcms", label: "ICMS", kind: "money", span: 2 },
      { path: "carga.produtoPredominante", label: "Produto predominante", span: 2 },
      { path: "carga.pesoBruto", label: "Peso bruto (kg)", kind: "qty" },
      { path: "carga.quantidadeVolumes", label: "Volumes", kind: "qty" },
    ],
  },
  { title: "NF-e transportadas", special: "documentosOriginarios" },
];

/** "itens[1].valorTotal" (formato das pendências) -> "itens.1.valorTotal" */
export const normalizePath = (campo: string) => campo.replace(/\[(\d+)\]/g, ".$1");

export const fieldId = (path: string) => `campo-${path.replace(/\./g, "-")}`;

export function getPath(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], obj);
}

/** Atualiza um caminho criando objetos intermediários (imutável). */
export function setPath<T>(obj: T, path: string, value: unknown): T {
  const [head, ...rest] = path.split(".");
  const source = (obj ?? {}) as Record<string, unknown>;
  const copy: Record<string, unknown> | unknown[] = Array.isArray(source)
    ? [...source]
    : { ...source };
  (copy as Record<string, unknown>)[head!] = rest.length
    ? setPath(source[head!], rest.join("."), value)
    : value;
  return copy as T;
}

/** Valor exibido no input: números com vírgula decimal. */
export function toInput(value: unknown, kind: FieldKind = "text"): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" && (kind === "money" || kind === "qty")) {
    return value.toLocaleString("pt-BR", {
      maximumFractionDigits: 6,
      useGrouping: false,
    });
  }
  return String(value);
}

/** Valor salvo: texto vazio vira null. Números seguem como texto e a API normaliza. */
export const fromInput = (raw: string): string | null => (raw.trim() === "" ? null : raw);
