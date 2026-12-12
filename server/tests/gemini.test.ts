import { describe, it, expect, vi, afterEach } from "vitest";
import { GeminiProvider } from "../src/ai/gemini.js";
import { AiProviderError } from "../src/ai/types.js";

const input = {
  buffer: Buffer.from("%PDF-fake"),
  mimeType: "application/pdf",
  fileName: "nf.pdf",
};

function geminiResponse(text: string, status = 200) {
  const body =
    status === 200
      ? {
          candidates: [
            { content: { role: "model", parts: [{ text }] }, finishReason: "STOP" },
          ],
          usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 420 },
          modelVersion: "gemini-test-001",
        }
      : { error: { code: status, message: text, status: "RESOURCE_EXHAUSTED" } };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("GeminiProvider", () => {
  it("envia o arquivo com o schema de saída estruturada e lê a resposta", async () => {
    const fetchMock = vi.fn(async () => geminiResponse('{"tipoDocumento":"danfe"}'));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new GeminiProvider({ apiKey: "k", model: "gemini-x", retries: 0 });
    const result = await provider.extract(input);

    expect(result).toEqual({
      output: { tipoDocumento: "danfe" },
      model: "gemini-test-001",
      inputTokens: 1500,
      outputTokens: 420,
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("models/gemini-x:generateContent");
    const body = JSON.parse(init.body as string);
    const parts = body.contents[0].parts;
    expect(parts[0].inlineData).toEqual({
      mimeType: "application/pdf",
      data: input.buffer.toString("base64"),
    });
    expect(body.generationConfig).toMatchObject({
      temperature: 0,
      responseMimeType: "application/json",
    });
    expect(
      body.generationConfig.responseJsonSchema.properties.tipoDocumento.enum,
    ).toEqual(["danfe", "cte", "desconhecido"]);
    expect(body.systemInstruction.parts[0].text).toContain("documentos fiscais");
  });

  it("tenta de novo em erro 429 e depois tem sucesso", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiResponse("quota", 429))
      .mockResolvedValueOnce(geminiResponse('{"tipoDocumento":"cte"}'));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new GeminiProvider({ apiKey: "k", model: "m", retries: 1 });
    const promise = provider.extract(input);
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toMatchObject({ output: { tipoDocumento: "cte" } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("não repete erros definitivos (400)", async () => {
    const fetchMock = vi.fn(async () => geminiResponse("bad request", 400));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new GeminiProvider({ apiKey: "k", model: "m", retries: 3 });
    await expect(provider.extract(input)).rejects.toMatchObject({
      name: "AiProviderError",
      retryable: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falha com mensagem clara quando o JSON vem quebrado", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => geminiResponse("{tipo: danfe")),
    );
    const provider = new GeminiProvider({ apiKey: "k", model: "m", retries: 0 });
    await expect(provider.extract(input)).rejects.toThrow(AiProviderError);
    await expect(provider.extract(input)).rejects.toThrow("JSON inválido");
  });
});
