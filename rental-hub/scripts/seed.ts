import { getDb, closeDb } from "../src/db/client";
import { seedDemo } from "./seed-data";

getDb().then(seedDemo).then(() => closeDb()).catch(async (e) => { console.error(e); await closeDb(); process.exit(1); });
