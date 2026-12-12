import { describe, it, expect } from "vitest";
import {
  isValidCnpj,
  isValidCpf,
  isValidCpfOrCnpj,
  isValidChaveAcesso,
  parseChaveAcesso,
  chaveAcessoDigit,
} from "../src/validation/documentos-br.js";

describe("isValidCnpj", () => {
  it("aceita CNPJ válido com ou sem máscara", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11222333000181")).toBe(true);
  });

  it("rejeita dígito verificador errado", () => {
    expect(isValidCnpj("11.222.333/0001-82")).toBe(false);
  });

  it("rejeita sequências repetidas e tamanho errado", () => {
    expect(isValidCnpj("00000000000000")).toBe(false);
    expect(isValidCnpj("1122233300018")).toBe(false);
  });

  it("aceita o CNPJ alfanumérico de exemplo da Receita Federal", () => {
    expect(isValidCnpj("12.ABC.345/01DE-35")).toBe(true);
    expect(isValidCnpj("12.ABC.345/01DE-36")).toBe(false);
  });
});

describe("isValidCpf", () => {
  it("valida CPF", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
  });

  it("isValidCpfOrCnpj decide pelo tamanho", () => {
    expect(isValidCpfOrCnpj("52998224725")).toBe(true);
    expect(isValidCpfOrCnpj("11222333000181")).toBe(true);
  });
});

describe("chave de acesso", () => {
  // 31 (MG) | 2603 | CNPJ | 55 | série 001 | nº 000012345 | tpEmis 1 | código 12345678
  const base =
    "31" + "2603" + "11222333000181" + "55" + "001" + "000012345" + "1" + "12345678";
  const chave = base + chaveAcessoDigit(base);

  it("gera e valida o dígito verificador", () => {
    expect(chave).toHaveLength(44);
    expect(isValidChaveAcesso(chave)).toBe(true);
  });

  it("aceita a chave formatada em blocos, como aparece no DANFE", () => {
    const formatada = chave.match(/.{1,4}/g)!.join(" ");
    expect(isValidChaveAcesso(formatada)).toBe(true);
  });

  it("detecta um dígito trocado (erro típico de leitura)", () => {
    const errada = chave.slice(0, 30) + ((Number(chave[30]) + 1) % 10) + chave.slice(31);
    expect(isValidChaveAcesso(errada)).toBe(false);
  });

  it("decompõe os campos da chave", () => {
    expect(parseChaveAcesso(chave)).toMatchObject({
      uf: "31",
      anoMes: "2603",
      cnpjEmitente: "11222333000181",
      modelo: "55",
      serie: "001",
      numero: "000012345",
    });
  });

  it("rejeita tamanho errado", () => {
    expect(parseChaveAcesso("123")).toBeNull();
    expect(isValidChaveAcesso(chave + "1")).toBe(false);
  });
});
