import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { migrateRequestsFromSupabase } from "../migrate-requests.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "..", ".env") });

try {
  const result = await migrateRequestsFromSupabase();
  if (!result.ok && result.skipped) {
    console.log(`[MIGRATION] ${result.message}`);
    process.exit(0);
  }

  if (!result.ok) {
    console.error("[MIGRATION] Migration failed.");
    process.exit(1);
  }

  console.log(
    `[MIGRATION] ${result.message} total=${result.total} inserted=${result.inserted} updated=${result.updated} skipped=${result.skippedRows || 0}`
  );
  process.exit(0);
} catch (error) {
  console.error("[MIGRATION] Unexpected error:", error?.message || error);
  process.exit(1);
}
