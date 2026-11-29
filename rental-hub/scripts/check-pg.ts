/**
 * Kiểm tra nhanh trên Postgres THẬT (không phải PGlite): các truy vấn dùng Date trong sql`...` phải chạy được.
 * Chạy: DATABASE_URL=postgres://... npx tsx scripts/check-pg.ts
 */
import { sql } from "drizzle-orm";
import { getDb, closeDb, databaseUrl } from "../src/db/client";
import { leads } from "../src/db/schema/sales";

(async () => {
  if (!databaseUrl()) throw new Error("Cần DATABASE_URL trỏ tới Postgres thật");
  const db = await getDb();
  const since = new Date(Date.now() - 7 * 86400000);
  const [r] = await db.select({ n: sql<number>`count(*) filter (where ${leads.createdAt} >= ${since})::int` }).from(leads);
  console.log("✔ Date trong sql`...` chạy được trên Postgres thật — khách mới 7 ngày:", r.n);
  await closeDb();
})().catch(async (e) => { console.error("✗", e.message, e.cause?.message ?? ""); await closeDb(); process.exit(1); });
