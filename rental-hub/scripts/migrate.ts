import { getDb, closeDb, dataDir } from "../src/db/client";

(async () => {
  await getDb();
  console.log("✔ Đã chạy migration:", dataDir());
  await closeDb();
})();
