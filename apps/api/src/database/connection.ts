import "dotenv/config";
import { Pool } from "pg";
export function createPool() {
  if (!process.env.DATABASE_URL)
    throw new Error("Thiếu DATABASE_URL trong apps/api/.env");
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
}
