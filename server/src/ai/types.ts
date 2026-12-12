export interface DocumentInput {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}

export interface ProviderResult {
  /** JSON devolvido pelo modelo, ainda não validado. */
  output: unknown;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Contrato de um provedor de IA. Trocar Gemini por outro modelo
 * significa implementar só esta interface.
 */
export interface AiProvider {
  readonly name: string;
  extract(input: DocumentInput): Promise<ProviderResult>;
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}
