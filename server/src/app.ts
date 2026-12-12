import express, { type ErrorRequestHandler } from "express";
import multer from "multer";
import path from "node:path";
import { existsSync } from "node:fs";
import { ZodError } from "zod";
import type { AiProvider } from "./ai/types.js";
import type { Db } from "./db/pool.js";
import { createDocumentRepository } from "./documents/repository.js";
import { documentRoutes } from "./documents/routes.js";
import {
  createDocumentService,
  InvalidInputError,
  NotFoundError,
} from "./documents/service.js";

export interface AppDeps {
  db: Db;
  provider: AiProvider;
  maxUploadMb?: number;
  /** Pasta com o build do front (servida em produção). */
  webDist?: string;
}

export function createApp({ db, provider, maxUploadMb = 10, webDist }: AppDeps) {
  const repo = createDocumentRepository(db);
  const service = createDocumentService(repo, provider);

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", async (_req, res) => {
    await db.query("SELECT 1");
    res.json({ status: "ok", provider: provider.name });
  });

  app.use("/api", documentRoutes({ service, repo, maxUploadMb }));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Rota não encontrada" });
  });

  if (webDist && existsSync(webDist)) {
    app.use(express.static(webDist, { maxAge: "1h", index: false }));
    // SPA: qualquer rota que não seja da API devolve o index.html
    app.get(/^(?!\/api).*/, (_req, res) =>
      res.sendFile(path.join(webDist, "index.html")),
    );
  }

  app.use(errorHandler);
  return app;
}

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: "Requisição inválida", details: err.issues });
  } else if (err instanceof InvalidInputError) {
    res
      .status(err.details ? 422 : 400)
      .json({ error: err.message, details: err.details });
  } else if (err instanceof NotFoundError) {
    res.status(404).json({ error: err.message });
  } else if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    res.status(status).json({
      error:
        err.code === "LIMIT_FILE_SIZE"
          ? "Arquivo maior que o limite permitido"
          : err.message,
    });
  } else if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: "JSON inválido no corpo da requisição" });
  } else {
    console.error("[api] erro não tratado", err);
    res.status(500).json({ error: "Erro interno" });
  }
};
