import { readFileSync } from "node:fs";
import { createPool } from "./connection";
import { migrate } from "./migrate";
import { seed } from "./seed";
import { importError } from "./errors";
async function run() {
  const action = process.argv[2];
  if (!["migrate", "seed"].includes(action))
    throw new Error("Dùng migrate hoặc seed");
  const pool = createPool();
  try {
    const client = await pool.connect();
    try {
      if (action === "migrate") {
        await migrate(client);
        console.log("Migration hoàn tất");
      } else
        console.log(
          await seed(
            client,
            JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8")),
          ),
        );
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}
run().catch((error) => {
  console.error(importError(error));
  process.exitCode = 1;
});
