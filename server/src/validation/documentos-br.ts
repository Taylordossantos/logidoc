/**
 * Validadores de documentos fiscais brasileiros.
 * Usados para conferir de forma determinística o que a IA extraiu.
 */

/** Remove tudo que não for dígito ou letra e converte para maiúsculas. */
export function onlyAlnum(value: string): string {
  return value.replace(/[^0-9a-zA-Z]/g, "").toUpperCase();
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Valor de um caractere no cálculo do dígito verificador.
 * Para dígitos é o próprio número; para letras segue a regra do
 * CNPJ alfanumérico (código ASCII - 48), o que mantém compatibilidade
 * com os CNPJs numéricos.
 */
function charValue(c: string): number {
  return c.charCodeAt(0) - 48;
}

function mod11Digit(base: string, weights: number[]): number {
  const sum = [...base].reduce((acc, c, i) => acc + charValue(c) * weights[i]!, 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

const CNPJ_W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_W2 = [6, ...CNPJ_W1];

/** Valida CNPJ numérico ou alfanumérico (12 caracteres + 2 dígitos verificadores). */
export function isValidCnpj(input: string): boolean {
  const cnpj = onlyAlnum(input);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj)) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false; // 00000000000000, 11111111111111...
  const d1 = mod11Digit(cnpj.slice(0, 12), CNPJ_W1);
  const d2 = mod11Digit(cnpj.slice(0, 12) + d1, CNPJ_W2);
  return cnpj.endsWith(`${d1}${d2}`);
}

export function isValidCpf(input: string): boolean {
  const cpf = onlyDigits(input);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    const sum = [...cpf.slice(0, len)].reduce(
      (acc, c, i) => acc + Number(c) * (len + 1 - i),
      0,
    );
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

export function isValidCpfOrCnpj(input: string): boolean {
  const value = onlyAlnum(input);
  return value.length === 11 ? isValidCpf(value) : isValidCnpj(value);
}

/**
 * Chave de acesso de NF-e (modelo 55) e CT-e (modelo 57): 44 posições.
 *
 *  cUF  AAMM  CNPJ do emitente  mod  série  número     tpEmis  código  DV
 *  2    4     14                2    3      9          1       8       1
 */
export interface ChaveAcesso {
  uf: string;
  anoMes: string; // AAMM
  cnpjEmitente: string;
  modelo: string;
  serie: string;
  numero: string;
  tipoEmissao: string;
  codigoNumerico: string;
  dv: string;
}

export function parseChaveAcesso(input: string): ChaveAcesso | null {
  const chave = onlyAlnum(input);
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(chave)) return null;
  return {
    uf: chave.slice(0, 2),
    anoMes: chave.slice(2, 6),
    cnpjEmitente: chave.slice(6, 20),
    modelo: chave.slice(20, 22),
    serie: chave.slice(22, 25),
    numero: chave.slice(25, 34),
    tipoEmissao: chave.slice(34, 35),
    codigoNumerico: chave.slice(35, 43),
    dv: chave.slice(43, 44),
  };
}

/** DV da chave: módulo 11 com pesos 2..9 aplicados da direita para a esquerda. */
export function chaveAcessoDigit(first43: string): number {
  let weight = 2;
  let sum = 0;
  for (let i = first43.length - 1; i >= 0; i--) {
    sum += charValue(first43[i]!) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function isValidChaveAcesso(input: string): boolean {
  const chave = onlyAlnum(input);
  if (!parseChaveAcesso(chave)) return false;
  return chaveAcessoDigit(chave.slice(0, 43)) === Number(chave[43]);
}

/** Códigos IBGE das UFs, usados nas duas primeiras posições da chave. */
export const UF_IBGE: Record<string, string> = {
  "11": "RO",
  "12": "AC",
  "13": "AM",
  "14": "RR",
  "15": "PA",
  "16": "AP",
  "17": "TO",
  "21": "MA",
  "22": "PI",
  "23": "CE",
  "24": "RN",
  "25": "PB",
  "26": "PE",
  "27": "AL",
  "28": "SE",
  "29": "BA",
  "31": "MG",
  "32": "ES",
  "33": "RJ",
  "35": "SP",
  "41": "PR",
  "42": "SC",
  "43": "RS",
  "50": "MS",
  "51": "MT",
  "52": "GO",
  "53": "DF",
};
