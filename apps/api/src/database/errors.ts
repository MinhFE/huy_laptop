import { ZodError } from "zod";
export class DatasetError extends Error {}
export function importError(error: unknown) {
  if (error instanceof ZodError)
    return (
      "Dữ liệu không hợp lệ: " +
      error.issues.map((i) => `${i.path.join(".")}: ${i.code}`).join("; ")
    );
  if (error instanceof DatasetError) return error.message;
  return "Không thực hiện được. Kiểm tra PostgreSQL và cấu hình backend.";
}
