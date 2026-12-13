import "reflect-metadata";
import { DatabaseService } from "../database/service";
import { AuthService } from "./service";

async function run() {
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk.toString();
    if (Buffer.byteLength(input) > 4096) throw new Error("input");
  }
  const database = new DatabaseService();
  try {
    await new AuthService(database).createAdmin(JSON.parse(input));
    console.log("Đã tạo tài khoản quản trị.");
  } finally {
    await database.onApplicationShutdown();
  }
}
run().catch(() => {
  console.error(
    "Không tạo được tài khoản quản trị. Kiểm tra dữ liệu, email trùng hoặc kết nối cơ sở dữ liệu.",
  );
  process.exitCode = 1;
});
