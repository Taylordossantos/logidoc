import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória"),
  AI_PROVIDER: z.enum(["gemini", "mock"]).default("gemini"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.8-flash"),
  PORT: z.coerce.number().int().positive().default(3000),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(10),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Configuração inválida:\n${issues.join("\n")}`);
  }
  const config = parsed.data;
  if (config.AI_PROVIDER === "gemini" && !config.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY é obrigatória quando AI_PROVIDER=gemini");
  }
  return config;
}
