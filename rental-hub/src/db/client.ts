/**
 * Kết nối CSDL — 2 chế độ, cùng schema & truy vấn:
 *  1. Có biến môi trường DATABASE_URL (hoặc POSTGRES_URL) → PostgreSQL thật (Neon / Supabase / server riêng).
 *     Dùng khi chạy trên Vercel/production. Migration + dữ liệu demo chạy lúc build (scripts/migrate.ts, seed.ts).
 *  2. Không có → PGlite (Postgres nhúng, lưu ở data/pglite) để chạy ngay trên máy không cần cài gì.
 * File này không import "server-only" để script (seed/migrate) và test dùng được.
 */
import path from "node:path";
import fs from "node:fs";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";

/** Kiểu CSDL dùng trong toàn app. Hai driver có cùng API query builder của Drizzle. */
export type DB = PgliteDatabase<typeof schema>;

type Holder = { db?: DB; close?: () => Promise<void>; ready?: Promise<DB> };
const g = globalThis as unknown as { __rentalHubDb?: Holder };
const holder: Holder = (g.__rentalHubDb ??= {});

const MIGRATIONS = () => path.join(/*turbopackIgnore: true*/ process.cwd(), "drizzle");

/** Chuỗi kết nối Postgres thật (nếu có). Neon/Supabase qua Vercel đặt sẵn một trong các biến này. */
export function databaseUrl(opts: { unpooled?: boolean } = {}): string | undefined {
  const env = process.env;
  if (opts.unpooled) return env.DATABASE_URL_UNPOOLED ?? env.POSTGRES_URL_NON_POOLING ?? env.DATABASE_URL ?? env.POSTGRES_URL;
  return env.DATABASE_URL ?? env.POSTGRES_URL;
}

export function dataDir() {
  return process.env.PGLITE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "pglite");
}

async function connectPostgres(url: string, max: number) {
  const { default: postgres } = await import("postgres");
  const { drizzle } = await import("drizzle-orm/postgres-js");
  // prepare: false để chạy được qua connection pooler (PgBouncer/Neon pooled)
  const client = postgres(url, { max, prepare: false, idle_timeout: 20, connect_timeout: 15 });
  const db = drizzle(client, { schema }) as unknown as DB;
  // Drizzle đặt serializer "trong suốt" cho các kiểu ngày giờ (vì nó tự đổi Date → chuỗi cho tham số gắn cột).
  // Nhưng Date truyền thẳng trong sql`...` (vd `created_at >= ${new Date()}`) sẽ lỗi với postgres-js, trong khi PGlite chạy được.
  // → Chuyển Date thành ISO string ở tầng driver để 2 chế độ CSDL hành xử giống nhau.
  const dateSafe = (v: unknown) => (v instanceof Date ? v.toISOString() : v);
  for (const type of ["1184", "1082", "1083", "1114", "1182", "1185", "1115", "1231"]) {
    (client.options.serializers as Record<string, (v: unknown) => unknown>)[type] = dateSafe;
  }
  return { db, client };
}

export async function getDb(): Promise<DB> {
  if (holder.db) return holder.db;
  if (!holder.ready) {
    holder.ready = (async () => {
      const url = databaseUrl();
      if (url) {
        const { db, client } = await connectPostgres(url, Number(process.env.DB_POOL_MAX ?? 5));
        // Migration chạy lúc build; bật RUN_MIGRATIONS=1 nếu muốn tự chạy khi khởi động.
        if (process.env.RUN_MIGRATIONS === "1") await runMigrations();
        holder.db = db;
        holder.close = () => client.end({ timeout: 5 });
        return db;
      }
      const dir = dataDir();
      // PGLITE_DIR=memory:// → CSDL trong bộ nhớ (dùng cho test)
      if (!dir.startsWith("memory://")) fs.mkdirSync(dir, { recursive: true });
      const { PGlite } = await import("@electric-sql/pglite");
      const { drizzle } = await import("drizzle-orm/pglite");
      const { migrate } = await import("drizzle-orm/pglite/migrator");
      const client = new PGlite(dir);
      const db = drizzle(client, { schema });
      await migrate(db, { migrationsFolder: MIGRATIONS() });
      holder.db = db;
      holder.close = () => client.close();
      return db;
    })();
  }
  return holder.ready;
}

/** Chạy migration trên Postgres thật (dùng kết nối trực tiếp, không qua pooler). Có khóa để không chạy chồng. */
export async function runMigrations() {
  const url = databaseUrl({ unpooled: true });
  if (!url) {
    await getDb(); // PGlite tự migrate khi mở
    return;
  }
  const { default: postgres } = await import("postgres");
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await client`select pg_advisory_lock(20261128)`;
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS() });
    await client`select pg_advisory_unlock(20261128)`;
  } finally {
    await client.end({ timeout: 5 });
  }
}

export async function closeDb() {
  await holder.close?.();
  holder.close = undefined;
  holder.db = undefined;
  holder.ready = undefined;
}
