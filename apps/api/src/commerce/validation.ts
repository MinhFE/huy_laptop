import { z } from "zod";
export const skuSchema = z.string().regex(/^[A-Z0-9]{1,40}$/);
const quantity = z.number().int().min(1).max(99);
export const addSchema = z.object({ sku: skuSchema, quantity }).strict();
export const quantitySchema = z.object({ quantity }).strict();
export const recipientSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z
      .string()
      .trim()
      .regex(/^[+0-9 ()-]{9,20}$/),
    address: z.string().trim().min(1).max(500),
  })
  .strict();
export const checkoutSchema = z
  .object({
    requestId: z.uuid(),
    cartVersion: z.number().int().nonnegative().max(2147483647),
    recipient: recipientSchema,
    items: z
      .array(
        z
          .object({
            sku: skuSchema,
            quantity,
            unitPrice: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
          })
          .strict(),
      )
      .min(1)
      .max(50)
      .refine(
        (items) => new Set(items.map((i) => i.sku)).size === items.length,
      ),
  })
  .strict();
export const transitionSchema = z
  .object({
    status: z.enum(["confirmed", "shipping", "completed", "cancelled"]),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .refine((v) => v.status !== "cancelled" || !!v.reason);
const date = z
  .string()
  .refine(
    (v) =>
      /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().startsWith(v),
  );
const pageNumber = (max: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(max));
export const adminOrderQuery = z
  .object({
    search: z.string().trim().max(120).default(""),
    status: z
      .enum([
        "all",
        "pending",
        "confirmed",
        "shipping",
        "completed",
        "cancelled",
      ])
      .default("all"),
    payment: z.enum(["all", "paid", "refunded"]).default("all"),
    from: date.optional(),
    to: date.optional(),
    page: pageNumber(100000).default(1),
    limit: pageNumber(100).default(10),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to);
