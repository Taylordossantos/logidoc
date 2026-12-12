import { describe, it, expect } from "vitest";
import { compare, flatten, sameValue } from "../scripts/eval.js";

describe("avaliação de acurácia", () => {
  it("achata objetos e listas em caminhos", () => {
    expect(flatten({ a: { b: [1, { c: "x" }] }, d: null })).toEqual({
      "a.b.0": 1,
      "a.b.1.c": "x",
      d: null,
    });
  });

  it("compara números com tolerância e textos sem diferenciar caixa/espaços", () => {
    expect(sameValue(1850, 1850.004)).toBe(true);
    expect(sameValue(1850, 1805)).toBe(false);
    expect(sameValue("Três  Pontas ", "três pontas")).toBe(true);
    expect(sameValue(null, "")).toBe(true);
  });

  it("conta acertos e lista os campos errados", () => {
    const r = compare(
      { numero: "48213", itens: [{ valorTotal: 592000 }], placa: null },
      { numero: "48231", itens: [{ valorTotal: 592000 }] },
    );
    expect(r).toEqual({
      total: 3,
      hits: 2,
      misses: [{ campo: "numero", esperado: "48213", obtido: "48231" }],
    });
  });
});
