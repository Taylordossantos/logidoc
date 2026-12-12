/**
 * Avaliação de acurácia da extração.
 *
 * Roda cada documento de samples/ pelo provedor de IA e compara, campo a
 * campo, com o gabarito (samples/<nome>.json). Mostra a acurácia por
 * documento, os campos errados e o tempo/tokens de cada chamada.
 *
 * Uso:
 *   GEMINI_API_KEY=... npm run eval -w server
 *   npm run eval -w server -- --provider mock      (testa o próprio script)
 *   npm run eval -w server -- --model gemini-3.5-flash-lite
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { GeminiProvider } from "../src/ai/gemini.js";
import { MockProvider } from "../src/ai/mock.js";
import type { AiProvider } from "../src/ai/types.js";
import { detectFileType } from "../src/documents/file-type.js";
import { ExtractionSchema } from "../src/extraction/schemas.js";
import { validateExtraction } from "../src/validation/rules.js";

const SAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../samples");

type Leaf = string | number | boolean | null;

/** { a: { b: [1, 2] } } -> { "a.b.0": 1, "a.b.1": 2 } */
export function flatten(value: unknown, prefix = "", out: Record<string, Leaf> = {}) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => flatten(v, prefix ? `${prefix}.${i}` : String(i), out));
  } else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value))
      flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else if (prefix) {
    out[prefix] = (value ?? null) as Leaf;
  }
  return out;
}

const normalizeText = (s: string) =>
  s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export function sameValue(expected: Leaf, actual: Leaf): boolean {
  if (expected === null || expected === "") return actual === null || actual === "";
  if (typeof expected === "number")
    return typeof actual === "number" && Math.abs(expected - actual) < 0.01;
  if (typeof expected === "string")
    return (
      typeof actual === "string" && normalizeText(expected) === normalizeText(actual)
    );
  return expected === actual;
}

export function compare(expected: unknown, actual: unknown) {
  const exp = flatten(expected);
  const act = flatten(actual);
  const misses: Array<{ campo: string; esperado: Leaf; obtido: Leaf | undefined }> = [];
  for (const [campo, value] of Object.entries(exp)) {
    // campos nulos no gabarito que o modelo omitiu contam como acerto
    if (!sameValue(value, act[campo] ?? null))
      misses.push({ campo, esperado: value, obtido: act[campo] });
  }
  const total = Object.keys(exp).length;
  return { total, hits: total - misses.length, misses };
}

/** "danfe-01-foto.jpg" usa o gabarito "danfe-01.json". */
const answerKeyFor = (file: string) =>
  file.replace(/(-foto)?\.(pdf|png|jpe?g|webp)$/i, ".json");

async function main() {
  const { values } = parseArgs({
    options: {
      provider: { type: "string", default: process.env.AI_PROVIDER ?? "gemini" },
      model: { type: "string", default: process.env.GEMINI_MODEL ?? "gemini-3.8-flash" },
      verbose: { type: "boolean", default: false },
    },
  });

  let provider: AiProvider;
  if (values.provider === "mock") {
    provider = new MockProvider();
  } else {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("Defina GEMINI_API_KEY (ou use --provider mock)");
    provider = new GeminiProvider({ apiKey, model: values.model! });
  }

  const files = (await readdir(SAMPLES))
    .filter((f) => /\.(pdf|png|jpe?g|webp)$/i.test(f))
    .sort();
  console.log(
    `\nAvaliando ${files.length} documentos com ${provider.name}${provider.name === "gemini" ? ` (${values.model})` : ""}\n`,
  );

  let totalFields = 0;
  let totalHits = 0;
  const rows: string[] = [];

  for (const file of files) {
    const buffer = await readFile(path.join(SAMPLES, file));
    const expected = ExtractionSchema.parse(
      JSON.parse(await readFile(path.join(SAMPLES, answerKeyFor(file)), "utf8")),
    );

    const started = performance.now();
    let row: string;
    try {
      const result = await provider.extract({
        buffer,
        mimeType: detectFileType(buffer) ?? "application/pdf",
        fileName: file,
      });
      const ms = Math.round(performance.now() - started);
      const parsed = ExtractionSchema.safeParse(result.output);
      if (!parsed.success) {
        row = `| ${file} | fora do schema | - | - | ${ms} ms | - |`;
      } else {
        const { total, hits, misses } = compare(expected, parsed.data);
        const issues = validateExtraction(parsed.data).issues.filter(
          (i) => i.severidade === "erro",
        );
        totalFields += total;
        totalHits += hits;
        const pct = ((hits / total) * 100).toFixed(1);
        const tokens =
          result.inputTokens != null
            ? `${result.inputTokens} + ${result.outputTokens}`
            : "-";
        row = `| ${file} | ${pct}% (${hits}/${total}) | ${parsed.data.tipoDocumento} | ${issues.length} | ${ms} ms | ${tokens} |`;
        if (misses.length && (values.verbose || misses.length <= 8)) {
          for (const m of misses) {
            console.log(
              `  ${file}  ${m.campo}: esperado ${JSON.stringify(m.esperado)}, obtido ${JSON.stringify(m.obtido ?? null)}`,
            );
          }
        }
      }
    } catch (err) {
      row = `| ${file} | falhou: ${(err as Error).message} | - | - | - | - |`;
    }
    rows.push(row);
  }

  console.log(
    "\n| Documento | Acurácia por campo | Tipo | Erros nas regras | Tempo | Tokens (entrada + saída) |",
  );
  console.log("|---|---|---|---|---|---|");
  rows.forEach((r) => console.log(r));
  if (totalFields > 0) {
    console.log(
      `\nAcurácia geral: ${((totalHits / totalFields) * 100).toFixed(1)}% (${totalHits}/${totalFields} campos)\n`,
    );
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await main();
}
