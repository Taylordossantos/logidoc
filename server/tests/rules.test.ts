import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { ExtractionSchema, type Danfe, type Cte } from "../src/extraction/schemas.js";
import {
  validateExtraction,
  validateDanfe,
  validateCte,
} from "../src/validation/rules.js";

const load = (name: string) =>
  ExtractionSchema.parse(JSON.parse(readFileSync(`samples/${name}.json`, "utf8")));

const today = new Date("2026-12-01T12:00:00Z");
const clone = <T>(v: T): T => structuredClone(v);
const campos = (issues: { campo: string }[]) => issues.map((i) => i.campo);

describe("documentos de exemplo", () => {
  it.each(["danfe-01", "danfe-02", "cte-01"])("%s passa sem pendências", (name) => {
    const r = validateExtraction(load(name), today);
    expect(r.issues).toEqual([]);
    expect(r.needsReview).toBe(false);
  });
});

describe("validateDanfe", () => {
  const base = load("danfe-01").danfe as Danfe;

  it("detecta chave de acesso com dígito trocado", () => {
    const d = clone(base);
    d.chaveAcesso = d.chaveAcesso!.replace(
      /^(.{30})(\d)/,
      (_, a, b) => a + ((+b + 1) % 10),
    );
    const issues = validateDanfe(d, today);
    expect(issues).toContainEqual(
      expect.objectContaining({ campo: "chaveAcesso", severidade: "erro" }),
    );
  });

  it("cruza o número da nota com o número embutido na chave", () => {
    const d = clone(base);
    d.numero = "48231"; // dígitos invertidos, erro típico de leitura
    expect(campos(validateDanfe(d, today))).toContain("numero");
  });

  it("cruza o CNPJ do emitente com a chave", () => {
    const d = clone(base);
    d.emitente!.cnpj = "11222333000181"; // válido, mas não é o da chave
    const issues = validateDanfe(d, today);
    expect(issues).toContainEqual(
      expect.objectContaining({
        campo: "emitente.cnpj",
        mensagem: expect.stringContaining("chave"),
      }),
    );
  });

  it("cruza o mês de emissão com a chave", () => {
    const d = clone(base);
    d.dataEmissao = "2026-10-18";
    expect(campos(validateDanfe(d, today))).toContain("dataEmissao");
  });

  it("acusa quando a soma dos itens não fecha com o total dos produtos", () => {
    const d = clone(base);
    d.itens[1]!.valorTotal = 13004; // vírgula lida no lugar errado
    const issues = validateDanfe(d, today);
    expect(issues).toContainEqual(
      expect.objectContaining({ campo: "totais.valorProdutos", severidade: "erro" }),
    );
    expect(campos(issues)).toContain("itens[1].valorTotal");
  });

  it("confere o total da nota considerando frete e desconto", () => {
    const d = clone(load("danfe-02").danfe as Danfe);
    expect(validateDanfe(d, today)).toEqual([]);
    d.totais!.valorDesconto = 0;
    expect(campos(validateDanfe(d, today))).toContain("totais.valorTotalNota");
  });

  it("aceita CPF como destinatário e rejeita CPF inválido", () => {
    const d = clone(load("danfe-02").danfe as Danfe);
    d.destinatario!.cpfCnpj = "52998224724";
    expect(campos(validateDanfe(d, today))).toContain("destinatario.cpfCnpj");
  });

  it("lista campos obrigatórios ausentes", () => {
    const d = clone(base);
    d.chaveAcesso = null;
    d.totais = null;
    d.itens = [];
    expect(campos(validateDanfe(d, today))).toEqual(
      expect.arrayContaining(["chaveAcesso", "totais.valorTotalNota", "itens"]),
    );
  });

  it("avisa sobre NCM, CFOP e pesos incoerentes sem bloquear", () => {
    const d = clone(base);
    d.itens[0]!.ncm = "0901";
    d.itens[0]!.cfop = "9999";
    d.transporte!.pesoLiquido = 30000;
    const r = validateExtraction({ tipoDocumento: "danfe", danfe: d, cte: null }, today);
    expect(r.issues.every((i) => i.severidade === "aviso")).toBe(true);
    expect(r.needsReview).toBe(false);
  });

  it("avisa sobre data de emissão no futuro", () => {
    const d = clone(base);
    expect(campos(validateDanfe(d, new Date("2026-11-01T12:00:00Z")))).toContain(
      "dataEmissao",
    );
  });
});

describe("validateCte", () => {
  const base = load("cte-01").cte as Cte;

  it("rejeita chave de NF-e no lugar da chave do CT-e", () => {
    const c = clone(base);
    c.chaveAcesso = (load("danfe-01").danfe as Danfe).chaveAcesso;
    expect(validateCte(c, today)).toContainEqual(
      expect.objectContaining({
        campo: "chaveAcesso",
        mensagem: expect.stringContaining("modelo 55"),
      }),
    );
  });

  it("valida as chaves das NF-e transportadas", () => {
    const c = clone(base);
    c.documentosOriginarios = ["123"];
    expect(campos(validateCte(c, today))).toContain("documentosOriginarios[0]");
  });

  it("avisa quando não há NF-e transportada", () => {
    const c = clone(base);
    c.documentosOriginarios = [];
    const r = validateCte(c, today);
    expect(r).toEqual([expect.objectContaining({ severidade: "aviso" })]);
  });
});

describe("validateExtraction", () => {
  it("marca documento desconhecido para revisão", () => {
    const r = validateExtraction({
      tipoDocumento: "desconhecido",
      danfe: null,
      cte: null,
    });
    expect(r.needsReview).toBe(true);
    expect(r.data).toBeNull();
  });

  it("marca para revisão quando o tipo veio sem dados", () => {
    const r = validateExtraction({ tipoDocumento: "cte", danfe: null, cte: null });
    expect(r.needsReview).toBe(true);
  });
});

describe("normalização da resposta do modelo", () => {
  it("aceita valores e datas no formato brasileiro", () => {
    const e = ExtractionSchema.parse({
      tipoDocumento: "danfe",
      danfe: {
        dataEmissao: "18/11/2026",
        emitente: { cnpj: "42.731.580/0001-37" },
        totais: { valorTotalNota: "R$ 726.840,00", valorFrete: "4800.50" },
      },
    });
    expect(e.danfe).toMatchObject({
      dataEmissao: "2026-11-18",
      emitente: { cnpj: "42731580000137" },
      totais: { valorTotalNota: 726840, valorFrete: 4800.5 },
      itens: [],
    });
  });
});
