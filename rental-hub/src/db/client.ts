/**
 * Kết nối CSDL. Hiện dùng PGlite (Postgres nhúng, lưu ở data/pglite) để chạy được ngay không cần server.
 * Khi lên production: đổi sang Postgres thật (Supabase) bằng drizzle-orm/postgres-js — schema & query giữ nguyên.
 * File này không import "server-only" để script (seed/migrate) dùng được.
 */
import path from "node:path";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

export type DB = PgliteDatabase<typeof schema>;

type Holder = { db?: DB; client?: PGlite; ready?: Promise<DB> };
const g = globalThis as unknown as { __rentalHubDb?: Holder };
const holder: Holder = (g.__rentalHubDb ??= {});

export function dataDir() {
  return process.env.PGLITE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "pglite");
}

export async function getDb(): Promise<DB> {
  if (holder.db) return holder.db;
  if (!holder.ready) {
    holder.ready = (async () => {
      const dir = dataDir();
      // PGLITE_DIR=memory:// → CSDL trong bộ nhớ (dùng cho test)
      if (!dir.startsWith("memory://")) fs.mkdirSync(dir, { recursive: true });
      const client = new PGlite(dir);
      const db = drizzle(client, { schema });
      await migrate(db, { migrationsFolder: path.join(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });
      holder.client = client;
      holder.db = db;
      return db;
    })();
  }
  return holder.ready;
}

export async function closeDb() {
  await holder.client?.close();
  holder.client = undefined;
  holder.db = undefined;
  holder.ready = undefined;
}
