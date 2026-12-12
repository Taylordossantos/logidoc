import { GoogleGenAI, ApiError } from "@google/genai";
import { extractionJsonSchema } from "../extraction/schemas.js";
import { SYSTEM_PROMPT, USER_PROMPT } from "./prompt.js";
import {
  AiProviderError,
  type AiProvider,
  type DocumentInput,
  type ProviderResult,
} from "./types.js";

export interface GeminiOptions {
  apiKey: string;
  model: string;
  /** Tentativas extras para erros temporários (429 / 5xx). */
  retries?: number;
  timeoutMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class GeminiProvider implements AiProvider {
  readonly name = "gemini";
  private readonly client: GoogleGenAI;

  constructor(private readonly opts: GeminiOptions) {
    this.client = new GoogleGenAI({ apiKey: opts.apiKey });
  }

  async extract(input: DocumentInput): Promise<ProviderResult> {
    const retries = this.opts.retries ?? 2;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.call(input);
      } catch (err) {
        const error = toProviderError(err);
        if (!error.retryable || attempt >= retries) throw error;
        await sleep(1000 * 2 ** attempt); // 1s, 2s...
      }
    }
  }

  private async call(input: DocumentInput): Promise<ProviderResult> {
    const response = await this.client.models.generateContent({
      model: this.opts.model,
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: input.mimeType,
                data: input.buffer.toString("base64"),
              },
            },
            { text: USER_PROMPT },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0,
        responseMimeType: "application/json",
        responseJsonSchema: extractionJsonSchema,
        abortSignal: AbortSignal.timeout(this.opts.timeoutMs ?? 60_000),
      },
    });

    const text = response.text;
    if (!text) throw new AiProviderError("O modelo não retornou conteúdo");

    let output: unknown;
    try {
      output = JSON.parse(text);
    } catch {
      throw new AiProviderError("O modelo retornou um JSON inválido");
    }

    return {
      output,
      model: response.modelVersion ?? this.opts.model,
      inputTokens: response.usageMetadata?.promptTokenCount,
      outputTokens: response.usageMetadata?.candidatesTokenCount,
    };
  }
}

function toProviderError(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;
  if (err instanceof ApiError) {
    const retryable = err.status === 429 || err.status >= 500;
    return new AiProviderError(
      `Gemini respondeu ${err.status}: ${err.message}`,
      retryable,
    );
  }
  if (
    err instanceof Error &&
    (err.name === "TimeoutError" || err.name === "AbortError")
  ) {
    return new AiProviderError("Tempo limite excedido ao chamar o Gemini", true);
  }
  return new AiProviderError(err instanceof Error ? err.message : String(err));
}
