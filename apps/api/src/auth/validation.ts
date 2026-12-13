import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

const email = z.string().trim().toLowerCase().max(254).email();
const name = z.string().trim().min(1).max(120);
export const registrationSchema = z
  .object({ name, email, password: z.string().min(8).max(128) })
  .strict();
export const loginSchema = z
  .object({ email, password: z.string().min(1).max(128) })
  .strict();
export const profileSchema = z
  .object({
    name,
    phone: z
      .string()
      .trim()
      .max(20)
      .refine((v) => v === "" || /^[+0-9 ()-]{9,20}$/.test(v)),
    address: z.string().trim().max(500),
  })
  .strict();
export function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success)
    throw new BadRequestException(
      "Thông tin chưa hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.",
    );
  return result.data;
}
