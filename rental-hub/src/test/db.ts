/**
 * Tiện ích test tích hợp với CSDL thật (PGlite trong bộ nhớ, mỗi file test 1 CSDL riêng).
 *
 *   import { setupTestDb, userByEmail } from "@/test/db";
 *   const db = await setupTestDb();                 // migrate + seed dữ liệu demo
 *   const manager = await userByEmail("quanly.anphat@demo.vn");
 */
import { eq } from "drizzle-orm";
import type { SessionUser } from "@/core/auth/session";

let ready: Promise<import("@/db/client").DB> | undefined;

export function setupTestDb() {
  process.env.PGLITE_DIR = "memory://";
  ready ??= (async () => {
    const { getDb } = await import("@/db/client");
    const { seedDemo } = await import("../../scripts/seed-data");
    const db = await getDb();
    await seedDemo(db);
    return db;
  })();
  return ready;
}

/** Dựng SessionUser từ email demo (giống getCurrentUser). */
export async function userByEmail(email: string): Promise<SessionUser> {
  const db = await setupTestDb();
  const { users, userScopes } = await import("@/db/schema/core");
  const [u] = await db.select().from(users).where(eq(users.email, email));
  if (!u) throw new Error(`Không có user ${email}`);
  const scopes = await db.select().from(userScopes).where(eq(userScopes.userId, u.id));
  return {
    id: u.id, name: u.name, email: u.email, role: u.role,
    scope: {
      investorIds: scopes.flatMap((s) => (s.investorId ? [s.investorId] : [])),
      buildingIds: scopes.flatMap((s) => (s.buildingId ? [s.buildingId] : [])),
    },
  };
}

export const DEMO = {
  admin: "admin@demo.vn",
  managerAP: "quanly.anphat@demo.vn",
  managerBM: "quanly.binhminh@demo.vn",
  accountant: "ketoan@demo.vn",
  technician: "kythuat@demo.vn",
  sales: "sales@demo.vn",
  sales2: "sales2@demo.vn",
  investorAP: "cdt.anphat@demo.vn",
  investorBM: "cdt.binhminh@demo.vn",
  ownerBM: "chunha.binhminh@demo.vn",
} as const;
