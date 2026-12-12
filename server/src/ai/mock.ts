import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { AiProvider, DocumentInput, ProviderResult } from "./types.js";

const SAMPLES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../samples",
);

/**
 * Provedor falso: devolve a extração de um documento de exemplo.
 * Permite rodar a demo e os testes sem chave de API.
 * O exemplo é escolhido pelo nome do arquivo (ex.: "cte-01.pdf" -> cte-01.json).
 */
export class MockProvider implements AiProvider {
  readonly name = "mock";

  async extract(input: DocumentInput): Promise<ProviderResult> {
    const base = path.basename(input.fileName).toLowerCase();
    const sample =
      ["danfe-01", "danfe-02", "cte-01"].find((s) => base.includes(s)) ??
      (base.includes("cte") || base.includes("dacte") ? "cte-01" : "danfe-01");
    const output = JSON.parse(
      await readFile(path.join(SAMPLES_DIR, `${sample}.json`), "utf8"),
    );
    return { output, model: "mock", inputTokens: 0, outputTokens: 0 };
  }
}
