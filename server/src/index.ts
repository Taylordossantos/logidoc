import path from "node:path";
import { fileURLToPath } from "node:url";
import { createProvider } from "./ai/index.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";

const config = loadConfig();
const db = createPool(config.DATABASE_URL);
await migrate(db);

const webDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../web/dist",
);
const app = createApp({
  db,
  provider: createProvider(config),
  maxUploadMb: config.MAX_UPLOAD_MB,
  webDist,
});

const server = app.listen(config.PORT, () => {
  console.log(
    `[logidoc] API em http://localhost:${config.PORT} (IA: ${config.AI_PROVIDER})`,
  );
});

// Encerramento limpo (Railway/Docker enviam SIGTERM no deploy)
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    server.close(() => db.end().then(() => process.exit(0)));
  });
}
