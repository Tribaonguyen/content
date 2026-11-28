import "server-only";
import { getDb as getDbInternal } from "./client";
export type { DB } from "./client";
export * as schema from "./schema";

/** Lấy kết nối CSDL (lazy, singleton, tự chạy migration lần đầu). Chỉ dùng phía server. */
export const getDb = getDbInternal;
