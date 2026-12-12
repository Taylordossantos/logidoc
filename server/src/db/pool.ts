import pg from "pg";

export type Db = pg.Pool;

export function createPool(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 10 });
  pool.on("error", (err) => console.error("[db] erro inesperado no pool", err));
  return pool;
}
