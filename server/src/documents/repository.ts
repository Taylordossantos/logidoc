import type { Db } from "../db/pool.js";
import type { DocType } from "../extraction/schemas.js";
import type { Issue } from "../validation/rules.js";

export type Status = "processando" | "extraido" | "revisar" | "revisado" | "erro";

export interface DocumentRow {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  docType: DocType | null;
  status: Status;
  data: Record<string, unknown> | null;
  issues: Issue[];
  error: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExtractionLog {
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  success: boolean;
  rawOutput?: unknown;
  error?: string | null;
}

const COLUMNS = `
  id, file_name AS "fileName", mime_type AS "mimeType", file_size AS "fileSize",
  doc_type AS "docType", status, data, issues, error,
  reviewed_at AS "reviewedAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

/** Acesso ao banco. Só SQL aqui; nenhuma regra de negócio. */
export function createDocumentRepository(db: Db) {
  return {
    async insert(file: { fileName: string; mimeType: string; buffer: Buffer }) {
      const { rows } = await db.query<DocumentRow>(
        `INSERT INTO documents (file_name, mime_type, file_size, file_data)
         VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
        [file.fileName, file.mimeType, file.buffer.length, file.buffer],
      );
      return rows[0]!;
    },

    async logExtraction(documentId: string, log: ExtractionLog) {
      await db.query(
        `INSERT INTO extractions
           (document_id, provider, model, latency_ms, input_tokens, output_tokens, success, raw_output, error)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          documentId,
          log.provider,
          log.model,
          log.latencyMs,
          log.inputTokens ?? null,
          log.outputTokens ?? null,
          log.success,
          log.rawOutput === undefined ? null : JSON.stringify(log.rawOutput),
          log.error ?? null,
        ],
      );
    },

    async saveResult(
      id: string,
      result: {
        status: Status;
        docType?: DocType | null;
        data?: unknown;
        issues?: Issue[];
        error?: string | null;
      },
    ) {
      const { rows } = await db.query<DocumentRow>(
        `UPDATE documents SET
           status = $2,
           doc_type = COALESCE($3, doc_type),
           data = $4,
           issues = $5,
           error = $6,
           reviewed_at = CASE WHEN $2 = 'revisado' THEN now() ELSE reviewed_at END,
           updated_at = now()
         WHERE id = $1 RETURNING ${COLUMNS}`,
        [
          id,
          result.status,
          result.docType ?? null,
          result.data === undefined ? null : JSON.stringify(result.data),
          JSON.stringify(result.issues ?? []),
          result.error ?? null,
        ],
      );
      return rows[0] ?? null;
    },

    async findById(id: string) {
      const { rows } = await db.query<DocumentRow>(
        `SELECT ${COLUMNS} FROM documents WHERE id = $1`,
        [id],
      );
      return rows[0] ?? null;
    },

    async findFile(id: string) {
      const { rows } = await db.query<{
        fileName: string;
        mimeType: string;
        data: Buffer;
      }>(
        `SELECT file_name AS "fileName", mime_type AS "mimeType", file_data AS data
         FROM documents WHERE id = $1`,
        [id],
      );
      return rows[0] ?? null;
    },

    async list(filters: {
      status?: Status;
      docType?: DocType;
      limit: number;
      offset: number;
    }) {
      const where: string[] = [];
      const params: unknown[] = [];
      if (filters.status) where.push(`status = $${params.push(filters.status)}`);
      if (filters.docType) where.push(`doc_type = $${params.push(filters.docType)}`);
      const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";

      const [items, total] = await Promise.all([
        db.query<DocumentRow>(
          `SELECT ${COLUMNS} FROM documents ${clause}
           ORDER BY created_at DESC
           LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
          [...params, filters.limit, filters.offset],
        ),
        db.query<{ count: string }>(`SELECT count(*) FROM documents ${clause}`, params),
      ]);
      return { items: items.rows, total: Number(total.rows[0]!.count) };
    },

    async listExtractions(documentId: string) {
      const { rows } = await db.query(
        `SELECT provider, model, latency_ms AS "latencyMs", input_tokens AS "inputTokens",
                output_tokens AS "outputTokens", success, error, created_at AS "createdAt"
         FROM extractions WHERE document_id = $1 ORDER BY created_at DESC`,
        [documentId],
      );
      return rows;
    },

    async delete(id: string) {
      const { rowCount } = await db.query("DELETE FROM documents WHERE id = $1", [id]);
      return (rowCount ?? 0) > 0;
    },

    async stats() {
      const [byStatus, ai] = await Promise.all([
        db.query<{ status: Status; count: string }>(
          "SELECT status, count(*) FROM documents GROUP BY status",
        ),
        db.query<{
          calls: string;
          failures: string;
          avgLatencyMs: string | null;
          p95LatencyMs: string | null;
          inputTokens: string | null;
          outputTokens: string | null;
        }>(
          `SELECT count(*) AS calls,
                  count(*) FILTER (WHERE NOT success) AS failures,
                  round(avg(latency_ms)) AS "avgLatencyMs",
                  percentile_disc(0.95) WITHIN GROUP (ORDER BY latency_ms) AS "p95LatencyMs",
                  sum(input_tokens) AS "inputTokens",
                  sum(output_tokens) AS "outputTokens"
           FROM extractions`,
        ),
      ]);
      const a = ai.rows[0]!;
      return {
        documentos: Object.fromEntries(
          byStatus.rows.map((r) => [r.status, Number(r.count)]),
        ),
        ia: {
          chamadas: Number(a.calls),
          falhas: Number(a.failures),
          latenciaMediaMs: a.avgLatencyMs === null ? null : Number(a.avgLatencyMs),
          latenciaP95Ms: a.p95LatencyMs === null ? null : Number(a.p95LatencyMs),
          tokensEntrada: Number(a.inputTokens ?? 0),
          tokensSaida: Number(a.outputTokens ?? 0),
        },
      };
    },
  };
}

export type DocumentRepository = ReturnType<typeof createDocumentRepository>;
