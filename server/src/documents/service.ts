import type { z } from "zod";
import type { AiProvider } from "../ai/types.js";
import { CteSchema, DanfeSchema, ExtractionSchema } from "../extraction/schemas.js";
import {
  validateCte,
  validateDanfe,
  validateExtraction,
  type Issue,
} from "../validation/rules.js";
import type { DocumentRepository, DocumentRow } from "./repository.js";

export class NotFoundError extends Error {
  constructor(message = "Documento não encontrado") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class InvalidInputError extends Error {
  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "InvalidInputError";
  }
}

/**
 * Orquestra o fluxo: salvar arquivo -> chamar IA -> validar formato ->
 * aplicar regras de negócio -> salvar resultado.
 */
export function createDocumentService(repo: DocumentRepository, provider: AiProvider) {
  async function extract(doc: DocumentRow, buffer: Buffer): Promise<DocumentRow> {
    const started = performance.now();
    let result;
    try {
      result = await provider.extract({
        buffer,
        mimeType: doc.mimeType,
        fileName: doc.fileName,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await repo.logExtraction(doc.id, {
        provider: provider.name,
        model: "-",
        latencyMs: Math.round(performance.now() - started),
        success: false,
        error: message,
      });
      return (await repo.saveResult(doc.id, {
        status: "erro",
        error: `Falha na IA: ${message}`,
      }))!;
    }

    const latencyMs = Math.round(performance.now() - started);
    const parsed = ExtractionSchema.safeParse(result.output);

    await repo.logExtraction(doc.id, {
      provider: provider.name,
      model: result.model,
      latencyMs,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      success: parsed.success,
      rawOutput: result.output,
      error: parsed.success ? null : "Resposta fora do schema esperado",
    });

    if (!parsed.success) {
      return (await repo.saveResult(doc.id, {
        status: "erro",
        error: "A resposta da IA não seguiu o formato esperado",
      }))!;
    }

    const validation = validateExtraction(parsed.data);
    return (await repo.saveResult(doc.id, {
      status: validation.needsReview ? "revisar" : "extraido",
      docType: validation.docType,
      data: validation.data,
      issues: validation.issues,
    }))!;
  }

  async function applyReview<T>(
    id: string,
    schema: z.ZodType<T>,
    validate: (data: T) => Issue[],
    data: unknown,
  ) {
    const parsed = schema.safeParse(data);
    if (!parsed.success)
      throw new InvalidInputError("Dados inválidos", parsed.error.issues);
    const issues = validate(parsed.data);
    const hasErrors = issues.some((i) => i.severidade === "erro");
    return (await repo.saveResult(id, {
      status: hasErrors ? "revisar" : "revisado",
      data: parsed.data,
      issues,
    }))!;
  }

  return {
    async upload(file: { fileName: string; mimeType: string; buffer: Buffer }) {
      const doc = await repo.insert(file);
      return extract(doc, file.buffer);
    },

    async reprocess(id: string) {
      const doc = await repo.findById(id);
      const file = await repo.findFile(id);
      if (!doc || !file) throw new NotFoundError();
      await repo.saveResult(id, { status: "processando" });
      return extract(doc, file.data);
    },

    /**
     * Revisão humana: recebe os dados corrigidos, valida o formato e roda as
     * regras de novo. Só vira "revisado" se não sobrar nenhum erro.
     */
    async review(id: string, data: unknown) {
      const doc = await repo.findById(id);
      if (!doc) throw new NotFoundError();
      if (doc.docType !== "danfe" && doc.docType !== "cte") {
        throw new InvalidInputError("Só é possível revisar documentos DANFE ou CT-e");
      }

      return doc.docType === "danfe"
        ? applyReview(id, DanfeSchema, validateDanfe, data)
        : applyReview(id, CteSchema, validateCte, data);
    },
  };
}

export type DocumentService = ReturnType<typeof createDocumentService>;
