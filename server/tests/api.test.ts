import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { readFileSync } from "node:fs";
import { createApp } from "../src/app.js";
import { createPool, type Db } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";
import { MockProvider } from "../src/ai/mock.js";
import type { AiProvider } from "../src/ai/types.js";

const DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgres://postgres:postgres@localhost:5432/logidoc_test";

const PDF = Buffer.from("%PDF-1.4\n% documento de teste\n");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

let db: Db;

beforeAll(async () => {
  db = createPool(DATABASE_URL);
  await migrate(db, () => {});
});

beforeEach(async () => {
  await db.query("TRUNCATE documents CASCADE");
});

afterAll(async () => {
  await db.end();
});

const appWith = (provider: AiProvider = new MockProvider()) =>
  createApp({ db, provider, maxUploadMb: 1 });

async function uploadSample(name: string, app = appWith()) {
  const res = await request(app)
    .post("/api/documents")
    .attach("file", PDF, `${name}.pdf`);
  expect(res.status).toBe(201);
  return res.body;
}

describe("POST /api/documents", () => {
  it("extrai um DANFE válido sem pendências", async () => {
    const doc = await uploadSample("danfe-01");
    expect(doc).toMatchObject({
      fileName: "danfe-01.pdf",
      mimeType: "application/pdf",
      docType: "danfe",
      status: "extraido",
      issues: [],
    });
    expect(doc.data.emitente.cnpj).toBe("42731580000137");
    expect(doc).not.toHaveProperty("fileData");
  });

  it("extrai um CT-e", async () => {
    const doc = await uploadSample("cte-01");
    expect(doc).toMatchObject({ docType: "cte", status: "extraido" });
  });

  it("aceita imagem e identifica o tipo pelos bytes, não pela extensão", async () => {
    const res = await request(appWith())
      .post("/api/documents")
      .attach("file", PNG, { filename: "danfe-01.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(201);
    expect(res.body.mimeType).toBe("image/png");
  });

  it("corrige acentos no nome do arquivo", async () => {
    const res = await request(appWith())
      .post("/api/documents")
      .attach("file", PDF, "Nota_Março.pdf");
    expect(res.body.fileName).toBe("Nota_Março.pdf");
  });

  it("rejeita arquivo que não é PDF nem imagem", async () => {
    const res = await request(appWith())
      .post("/api/documents")
      .attach("file", Buffer.from("texto qualquer"), "nota.pdf");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Formato não suportado/);
  });

  it("rejeita requisição sem arquivo", async () => {
    const res = await request(appWith()).post("/api/documents");
    expect(res.status).toBe(400);
  });

  it("rejeita arquivo acima do limite", async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(1.5 * 1024 * 1024)]);
    const res = await request(appWith())
      .post("/api/documents")
      .attach("file", big, "grande.pdf");
    expect(res.status).toBe(413);
  });

  it("registra falha da IA e marca o documento com erro", async () => {
    const failing: AiProvider = {
      name: "falha",
      extract: async () => {
        throw new Error("quota excedida");
      },
    };
    const res = await request(appWith(failing))
      .post("/api/documents")
      .attach("file", PDF, "x.pdf");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "erro",
      error: "Falha na IA: quota excedida",
    });

    const detail = await request(appWith()).get(`/api/documents/${res.body.id}`);
    expect(detail.body.extractions).toEqual([
      expect.objectContaining({
        provider: "falha",
        success: false,
        error: "quota excedida",
      }),
    ]);
  });

  it("marca erro quando a resposta da IA foge do schema", async () => {
    const garbage: AiProvider = {
      name: "lixo",
      extract: async () => ({ output: { tipoDocumento: "boleto" }, model: "x" }),
    };
    const res = await request(appWith(garbage))
      .post("/api/documents")
      .attach("file", PDF, "x.pdf");
    expect(res.body).toMatchObject({ status: "erro" });
    expect(res.body.error).toMatch(/formato esperado/);
  });

  it("manda para revisão quando as regras encontram erro", async () => {
    const sample = JSON.parse(readFileSync("samples/danfe-01.json", "utf8"));
    sample.danfe.numero = "48231";
    const provider: AiProvider = {
      name: "fake",
      extract: async () => ({
        output: sample,
        model: "fake",
        inputTokens: 10,
        outputTokens: 5,
      }),
    };
    const res = await request(appWith(provider))
      .post("/api/documents")
      .attach("file", PDF, "x.pdf");
    expect(res.body.status).toBe("revisar");
    expect(res.body.issues).toContainEqual(expect.objectContaining({ campo: "numero" }));
  });
});

describe("consultas", () => {
  it("lista com filtros e paginação", async () => {
    await uploadSample("danfe-01");
    await uploadSample("danfe-02");
    await uploadSample("cte-01");

    const all = await request(appWith()).get("/api/documents");
    expect(all.body.total).toBe(3);
    expect(all.body.items[0].fileName).toBe("cte-01.pdf"); // mais recente primeiro

    const ctes = await request(appWith()).get("/api/documents?tipo=cte");
    expect(ctes.body.items).toHaveLength(1);

    const page = await request(appWith()).get("/api/documents?limit=2&offset=2");
    expect(page.body.items).toHaveLength(1);
  });

  it("valida os parâmetros da listagem", async () => {
    const res = await request(appWith()).get("/api/documents?status=qualquer");
    expect(res.status).toBe(400);
  });

  it("detalha o documento com o histórico de extrações", async () => {
    const doc = await uploadSample("danfe-01");
    const res = await request(appWith()).get(`/api/documents/${doc.id}`);
    expect(res.status).toBe(200);
    expect(res.body.extractions).toEqual([
      expect.objectContaining({ provider: "mock", model: "mock", success: true }),
    ]);
  });

  it("devolve o arquivo original", async () => {
    const doc = await uploadSample("danfe-01");
    const res = await request(appWith()).get(`/api/documents/${doc.id}/file`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(Buffer.from(res.body).equals(PDF)).toBe(true);
  });

  it("responde 400 para id malformado e 404 para inexistente", async () => {
    expect((await request(appWith()).get("/api/documents/abc")).status).toBe(400);
    const missing = await request(appWith()).get(
      "/api/documents/00000000-0000-4000-8000-000000000000",
    );
    expect(missing.status).toBe(404);
  });

  it("resume estatísticas de documentos e da IA", async () => {
    await uploadSample("danfe-01");
    await uploadSample("cte-01");
    const res = await request(appWith()).get("/api/stats");
    expect(res.body.documentos).toEqual({ extraido: 2 });
    expect(res.body.ia).toMatchObject({ chamadas: 2, falhas: 0 });
  });
});

describe("revisão humana", () => {
  it("corrige um campo e o documento passa a revisado", async () => {
    const sample = JSON.parse(readFileSync("samples/danfe-01.json", "utf8"));
    const wrong = structuredClone(sample);
    wrong.danfe.numero = "48231";
    const provider: AiProvider = {
      name: "fake",
      extract: async () => ({ output: wrong, model: "f" }),
    };
    const doc = (
      await request(appWith(provider)).post("/api/documents").attach("file", PDF, "x.pdf")
    ).body;
    expect(doc.status).toBe("revisar");

    const res = await request(appWith())
      .patch(`/api/documents/${doc.id}`)
      .send({ data: { ...doc.data, numero: "48213" } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "revisado", issues: [] });
    expect(res.body.reviewedAt).not.toBeNull();
  });

  it("mantém em revisão se a correção ainda tiver erro", async () => {
    const doc = await uploadSample("danfe-01");
    const res = await request(appWith())
      .patch(`/api/documents/${doc.id}`)
      .send({ data: { ...doc.data, chaveAcesso: "123" } });
    expect(res.body.status).toBe("revisar");
    expect(res.body.issues[0].campo).toBe("chaveAcesso");
  });

  it("responde 422 quando os dados enviados têm formato inválido", async () => {
    const doc = await uploadSample("danfe-01");
    const res = await request(appWith())
      .patch(`/api/documents/${doc.id}`)
      .send({ data: { ...doc.data, itens: "não é lista" } });
    expect(res.status).toBe(422);
  });

  it("reprocessa e apaga", async () => {
    const doc = await uploadSample("cte-01");
    const re = await request(appWith()).post(`/api/documents/${doc.id}/reprocess`);
    expect(re.body.status).toBe("extraido");
    const detail = await request(appWith()).get(`/api/documents/${doc.id}`);
    expect(detail.body.extractions).toHaveLength(2);

    expect((await request(appWith()).delete(`/api/documents/${doc.id}`)).status).toBe(
      204,
    );
    expect((await request(appWith()).get(`/api/documents/${doc.id}`)).status).toBe(404);
  });
});

describe("infra", () => {
  it("health check confere o banco", async () => {
    const res = await request(appWith()).get("/api/health");
    expect(res.body).toEqual({ status: "ok", provider: "mock" });
  });

  it("rota de API inexistente responde 404 em JSON", async () => {
    const res = await request(appWith()).get("/api/nada");
    expect(res.status).toBe(404);
  });
});
