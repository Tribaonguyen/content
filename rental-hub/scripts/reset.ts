import fs from "node:fs";
import { dataDir } from "../src/db/client";

/** Xóa sạch CSDL demo (data/pglite). Sau đó chạy: npm run db:seed */
fs.rmSync(dataDir(), { recursive: true, force: true });
console.log("✔ Đã xóa CSDL:", dataDir());
