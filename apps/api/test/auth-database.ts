import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { migrate } from "../src/database/migrate";
import { AuthService } from "../src/auth/service";
// PGlite suites are offline. database/connection loads .env transitively; do not
// let a new model-backed path accidentally spend a real provider key in tests.
process.env.DEEPSEEK_API_KEY = "";
process.env.DEEPSEEK_MODEL = "";
process.env.DEEPSEEK_DAILY_CALL_LIMIT = "0";
export async function authDatabase() {
  const db = new PGlite({ extensions: { unaccent } });
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      if (!values && sql.includes(";")) {
        await db.exec(sql);
        return { rows: [], rowCount: 0 };
      }
      const result = await db.query(sql, values);
      return {
        ...result,
        rowCount: result.rows.length || result.affectedRows || 0,
      };
    },
    release: () => {},
  };
  await migrate(client as any);
  // PGlite has one connection; production concurrency is also checked against real PostgreSQL.
  const pool = { ...client, connect: async () => client };
  return { db, auth: new AuthService({ pool } as any), pool };
}
