import type { Cte, Danfe, Extraction } from "../extraction/schemas.js";
import {
  UF_IBGE,
  isValidChaveAcesso,
  isValidCnpj,
  isValidCpfOrCnpj,
  parseChaveAcesso,
} from "./documentos-br.js";

/**
 * Regras de consistência aplicadas sobre a saída da IA.
 *
 * A IA lê o documento; estas regras conferem o que foi lido usando
 * informações que não dependem do modelo: dígitos verificadores, dados
 * embutidos na chave de acesso e somas que precisam fechar.
 *
 * - "erro": o dado está certamente errado ou faltando -> vai para revisão
 * - "aviso": vale conferir, mas não bloqueia
 */
export type Severity = "erro" | "aviso";

export interface Issue {
  campo: string;
  severidade: Severity;
  mensagem: string;
}

/** Tolerância para arredondamentos em valores monetários (R$ 0,05). */
const MONEY_TOLERANCE = 0.05;

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function differs(a: number, b: number, tolerance = MONEY_TOLERANCE) {
  return Math.abs(a - b) > tolerance;
}

function sum(values: Array<number | null | undefined>) {
  return values.reduce<number>((acc, v) => acc + (v ?? 0), 0);
}

type IssueSink = (campo: string, severidade: Severity, mensagem: string) => void;

function requireFields(
  report: IssueSink,
  fields: Record<string, unknown>,
  severidade: Severity = "erro",
) {
  for (const [campo, value] of Object.entries(fields)) {
    if (value === null || value === undefined || value === "") {
      report(campo, severidade, "Campo obrigatório não encontrado no documento");
    }
  }
}

/** Regras comuns a NF-e e CT-e envolvendo a chave de acesso. */
function checkChave(
  report: IssueSink,
  doc: Pick<Danfe, "chaveAcesso" | "numero" | "serie" | "dataEmissao"> & {
    cnpjEmitente?: string | null;
  },
  modeloEsperado: "55" | "57",
) {
  if (!doc.chaveAcesso) return; // ausência já reportada em requireFields

  if (!isValidChaveAcesso(doc.chaveAcesso)) {
    report(
      "chaveAcesso",
      "erro",
      "Chave de acesso inválida (tamanho ou dígito verificador não confere)",
    );
    return;
  }

  const chave = parseChaveAcesso(doc.chaveAcesso)!;
  const nome = modeloEsperado === "55" ? "NF-e" : "CT-e";

  if (chave.modelo !== modeloEsperado) {
    report(
      "chaveAcesso",
      "erro",
      `A chave é de um documento modelo ${chave.modelo}, mas era esperado ${nome} (modelo ${modeloEsperado})`,
    );
  }
  if (!UF_IBGE[chave.uf]) {
    report("chaveAcesso", "aviso", `Código de UF ${chave.uf} desconhecido`);
  }
  if (doc.cnpjEmitente && doc.cnpjEmitente !== chave.cnpjEmitente) {
    report(
      "emitente.cnpj",
      "erro",
      `CNPJ do emitente difere do que está na chave de acesso (${chave.cnpjEmitente})`,
    );
  }
  if (doc.numero && Number(doc.numero) !== Number(chave.numero)) {
    report(
      "numero",
      "erro",
      `Número ${doc.numero} difere do que está na chave (${Number(chave.numero)})`,
    );
  }
  if (doc.serie && Number(doc.serie) !== Number(chave.serie)) {
    report(
      "serie",
      "erro",
      `Série ${doc.serie} difere da que está na chave (${Number(chave.serie)})`,
    );
  }
  if (doc.dataEmissao) {
    const aamm = doc.dataEmissao.slice(2, 4) + doc.dataEmissao.slice(5, 7);
    if (aamm !== chave.anoMes) {
      report(
        "dataEmissao",
        "erro",
        `Mês/ano de emissão difere do que está na chave (${chave.anoMes.slice(2)}/20${chave.anoMes.slice(0, 2)})`,
      );
    }
  }
}

function checkDate(
  report: IssueSink,
  campo: string,
  value: string | null | undefined,
  today: Date,
) {
  if (!value) return;
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    report(campo, "erro", "Data inválida");
  } else if (date.getTime() > today.getTime() + 24 * 3600 * 1000) {
    report(campo, "aviso", "Data de emissão no futuro");
  }
}

function checkDocumento(
  report: IssueSink,
  campo: string,
  value: string | null | undefined,
  tipo: "cnpj" | "cpfCnpj",
) {
  if (!value) return;
  const ok = tipo === "cnpj" ? isValidCnpj(value) : isValidCpfOrCnpj(value);
  if (!ok)
    report(
      campo,
      "erro",
      `${tipo === "cnpj" ? "CNPJ" : "CPF/CNPJ"} inválido (dígito verificador não confere)`,
    );
}

export function validateDanfe(d: Danfe, today = new Date()): Issue[] {
  const issues: Issue[] = [];
  const report: IssueSink = (campo, severidade, mensagem) =>
    issues.push({ campo, severidade, mensagem });

  requireFields(report, {
    chaveAcesso: d.chaveAcesso,
    numero: d.numero,
    dataEmissao: d.dataEmissao,
    "emitente.cnpj": d.emitente?.cnpj,
    "emitente.razaoSocial": d.emitente?.razaoSocial,
    "destinatario.cpfCnpj": d.destinatario?.cpfCnpj,
    "totais.valorTotalNota": d.totais?.valorTotalNota,
  });

  checkChave(report, { ...d, cnpjEmitente: d.emitente?.cnpj }, "55");
  checkDate(report, "dataEmissao", d.dataEmissao, today);
  checkDocumento(report, "emitente.cnpj", d.emitente?.cnpj, "cnpj");
  checkDocumento(report, "destinatario.cpfCnpj", d.destinatario?.cpfCnpj, "cpfCnpj");
  checkDocumento(
    report,
    "transporte.cnpjTransportadora",
    d.transporte?.cnpjTransportadora,
    "cnpj",
  );

  if (d.itens.length === 0) {
    report("itens", "erro", "Nenhum item foi extraído");
  }

  d.itens.forEach((item, i) => {
    const campo = `itens[${i}]`;
    if (
      item.quantidade != null &&
      item.valorUnitario != null &&
      item.valorTotal != null
    ) {
      const esperado = item.quantidade * item.valorUnitario;
      // tolerância proporcional: valores unitários costumam ter mais casas decimais
      if (
        differs(
          esperado,
          item.valorTotal,
          Math.max(MONEY_TOLERANCE, item.valorTotal * 0.001),
        )
      ) {
        report(
          `${campo}.valorTotal`,
          "aviso",
          `Quantidade × valor unitário = ${brl(esperado)}, mas o total do item é ${brl(item.valorTotal)}`,
        );
      }
    }
    if (item.ncm && !/^\d{8}$/.test(item.ncm)) {
      report(`${campo}.ncm`, "aviso", "NCM deve ter 8 dígitos");
    }
    if (item.cfop && !/^[1-7]\d{3}$/.test(item.cfop)) {
      report(`${campo}.cfop`, "aviso", "CFOP inválido");
    }
  });

  const t = d.totais;
  if (t) {
    const somaItens = sum(d.itens.map((i) => i.valorTotal));
    if (
      d.itens.length > 0 &&
      t.valorProdutos != null &&
      differs(somaItens, t.valorProdutos)
    ) {
      report(
        "totais.valorProdutos",
        "erro",
        `A soma dos itens (${brl(somaItens)}) não bate com o total dos produtos (${brl(t.valorProdutos)})`,
      );
    }
    if (t.valorProdutos != null && t.valorTotalNota != null) {
      const calculado =
        t.valorProdutos +
        sum([
          t.valorFrete,
          t.valorSeguro,
          t.valorOutrasDespesas,
          t.valorIpi,
          t.valorIcmsSt,
        ]) -
        (t.valorDesconto ?? 0);
      if (differs(calculado, t.valorTotalNota)) {
        report(
          "totais.valorTotalNota",
          "aviso",
          `Produtos + frete + seguro + outras + IPI + ST − desconto = ${brl(calculado)}, mas o total da nota é ${brl(t.valorTotalNota)}`,
        );
      }
    }
  }

  const tr = d.transporte;
  if (tr?.pesoBruto != null && tr.pesoLiquido != null && tr.pesoLiquido > tr.pesoBruto) {
    report("transporte.pesoLiquido", "aviso", "Peso líquido maior que o peso bruto");
  }

  return issues;
}

export function validateCte(c: Cte, today = new Date()): Issue[] {
  const issues: Issue[] = [];
  const report: IssueSink = (campo, severidade, mensagem) =>
    issues.push({ campo, severidade, mensagem });

  requireFields(report, {
    chaveAcesso: c.chaveAcesso,
    numero: c.numero,
    dataEmissao: c.dataEmissao,
    "emitente.cnpj": c.emitente?.cnpj,
    "emitente.razaoSocial": c.emitente?.razaoSocial,
    "remetente.cpfCnpj": c.remetente?.cpfCnpj,
    "destinatario.cpfCnpj": c.destinatario?.cpfCnpj,
    "valores.valorPrestacao": c.valores?.valorPrestacao,
  });

  checkChave(report, { ...c, cnpjEmitente: c.emitente?.cnpj }, "57");
  checkDate(report, "dataEmissao", c.dataEmissao, today);
  checkDocumento(report, "emitente.cnpj", c.emitente?.cnpj, "cnpj");
  checkDocumento(report, "remetente.cpfCnpj", c.remetente?.cpfCnpj, "cpfCnpj");
  checkDocumento(report, "destinatario.cpfCnpj", c.destinatario?.cpfCnpj, "cpfCnpj");
  checkDocumento(report, "tomador.cpfCnpj", c.tomador?.cpfCnpj, "cpfCnpj");

  c.documentosOriginarios.forEach((chave, i) => {
    if (!chave) return;
    if (!isValidChaveAcesso(chave)) {
      report(
        `documentosOriginarios[${i}]`,
        "erro",
        "Chave da NF-e transportada é inválida",
      );
    } else if (parseChaveAcesso(chave)!.modelo !== "55") {
      report(
        `documentosOriginarios[${i}]`,
        "aviso",
        "Documento originário não é uma NF-e",
      );
    }
  });

  if (c.documentosOriginarios.length === 0) {
    report(
      "documentosOriginarios",
      "aviso",
      "Nenhuma NF-e transportada foi identificada",
    );
  }

  const v = c.valores;
  if (
    v?.valorReceber != null &&
    v.valorPrestacao != null &&
    v.valorReceber > v.valorPrestacao + MONEY_TOLERANCE
  ) {
    report(
      "valores.valorReceber",
      "aviso",
      "Valor a receber maior que o valor da prestação",
    );
  }

  return issues;
}

export interface ValidationResult {
  docType: Extraction["tipoDocumento"];
  data: Danfe | Cte | null;
  issues: Issue[];
  needsReview: boolean;
}

/** Ponto de entrada: escolhe as regras pelo tipo identificado pela IA. */
export function validateExtraction(e: Extraction, today = new Date()): ValidationResult {
  let data: Danfe | Cte | null = null;
  let issues: Issue[];

  if (e.tipoDocumento === "danfe" && e.danfe) {
    data = e.danfe;
    issues = validateDanfe(e.danfe, today);
  } else if (e.tipoDocumento === "cte" && e.cte) {
    data = e.cte;
    issues = validateCte(e.cte, today);
  } else if (e.tipoDocumento === "desconhecido") {
    issues = [
      {
        campo: "tipoDocumento",
        severidade: "erro",
        mensagem: "O documento não foi reconhecido como DANFE nem como DACTE",
      },
    ];
  } else {
    issues = [
      {
        campo: "tipoDocumento",
        severidade: "erro",
        mensagem: `Tipo ${e.tipoDocumento} identificado, mas os dados não foram extraídos`,
      },
    ];
  }

  return {
    docType: e.tipoDocumento,
    data,
    issues,
    needsReview: issues.some((i) => i.severidade === "erro"),
  };
}
