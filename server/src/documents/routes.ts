import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { DOC_TYPES } from "../extraction/schemas.js";
import { detectFileType } from "./file-type.js";
import type { DocumentRepository } from "./repository.js";
import { InvalidInputError, NotFoundError, type DocumentService } from "./service.js";

const IdParam = z.object({ id: z.uuid({ message: "id inválido" }) });

const ListQuery = z.object({
  status: z.enum(["processando", "extraido", "revisar", "revisado", "erro"]).optional(),
  tipo: z.enum(DOC_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export function documentRoutes(deps: {
  service: DocumentService;
  repo: DocumentRepository;
  maxUploadMb: number;
}) {
  const { service, repo } = deps;
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.maxUploadMb * 1024 * 1024, files: 1 },
  });

  router.post("/documents", upload.single("file"), async (req, res) => {
    if (!req.file) throw new InvalidInputError('Envie o arquivo no campo "file"');
    const mimeType = detectFileType(req.file.buffer);
    if (!mimeType) {
      throw new InvalidInputError("Formato não suportado. Envie PDF, PNG, JPG ou WEBP.");
    }
    // multer entrega o nome em latin1; corrige acentos ("Nota_Março.pdf")
    const fileName = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const doc = await service.upload({ fileName, mimeType, buffer: req.file.buffer });
    res.status(201).json(doc);
  });

  router.get("/documents", async (req, res) => {
    const q = ListQuery.parse(req.query);
    const result = await repo.list({
      status: q.status,
      docType: q.tipo,
      limit: q.limit,
      offset: q.offset,
    });
    res.json({ ...result, limit: q.limit, offset: q.offset });
  });

  router.get("/documents/:id", async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const doc = await repo.findById(id);
    if (!doc) throw new NotFoundError();
    res.json({ ...doc, extractions: await repo.listExtractions(id) });
  });

  router.get("/documents/:id/file", async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const file = await repo.findFile(id);
    if (!file) throw new NotFoundError();
    res
      .type(file.mimeType)
      .set(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      )
      .set("X-Content-Type-Options", "nosniff")
      .send(file.data);
  });

  router.patch("/documents/:id", async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const body = z.object({ data: z.record(z.string(), z.unknown()) }).parse(req.body);
    res.json(await service.review(id, body.data));
  });

  router.post("/documents/:id/reprocess", async (req, res) => {
    const { id } = IdParam.parse(req.params);
    res.json(await service.reprocess(id));
  });

  router.delete("/documents/:id", async (req, res) => {
    const { id } = IdParam.parse(req.params);
    if (!(await repo.delete(id))) throw new NotFoundError();
    res.status(204).end();
  });

  router.get("/stats", async (_req, res) => {
    res.json(await repo.stats());
  });

  return router;
}
