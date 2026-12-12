import type { Config } from "../config.js";
import { GeminiProvider } from "./gemini.js";
import { MockProvider } from "./mock.js";
import type { AiProvider } from "./types.js";

export function createProvider(config: Config): AiProvider {
  if (config.AI_PROVIDER === "mock") return new MockProvider();
  return new GeminiProvider({
    apiKey: config.GEMINI_API_KEY!,
    model: config.GEMINI_MODEL,
  });
}

export * from "./types.js";
