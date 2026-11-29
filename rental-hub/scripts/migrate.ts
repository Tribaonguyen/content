import { runMigrations, closeDb, databaseUrl, dataDir } from "../src/db/client";

(async () => {
  await runMigrations();
  console.log("✔ Đã chạy migration:", databaseUrl() ? "PostgreSQL (DATABASE_URL)" : dataDir());
  await closeDb();
})().catch(async (e) => { console.error(e); await closeDb(); process.exit(1); });
