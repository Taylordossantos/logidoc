import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // os testes de API compartilham o mesmo banco: rodar arquivos em sequência
    fileParallelism: false,
    coverage: { include: ["src/**"], exclude: ["src/index.ts"] },
  },
});
