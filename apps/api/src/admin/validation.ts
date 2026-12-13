import { z } from "zod";
import { referenceUrl, supplierReference } from "./reference-policy";
export const sku = z.string().regex(/^[A-Z0-9]{1,40}$/);
export const version = z.number().int().min(1).max(2147483646);
const text = (max: number) => z.string().trim().max(max).default("");
const optionalNumber = (max: number) =>
  z.number().positive().max(max).nullable().default(null);
export const sourceUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (!value) return true;
    try {
      const u = new URL(value);
      return (
        ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
      );
    } catch {
      return false;
    }
  })
  .default("");
const date = text(10).refine(
  (value) =>
    !value ||
    (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().startsWith(value)),
);
const media = z
  .object({
    id: z.uuid().optional(),
    legacyIndex: z.number().int().min(0).max(4).optional(),
    alt: text(300),
    source: sourceUrl,
    license: text(500),
    primary: z.boolean().default(false),
  })
  .strict()
  .refine((v) => (v.id !== undefined) !== (v.legacyIndex !== undefined));
export const formSchema = z
  .object({
    brand: z.string().trim().min(1).max(60),
    model: z.string().trim().min(1).max(200),
    price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    stock: z.number().int().min(0).max(1000000),
    active: z.boolean().default(false),
    cpu: z.string().trim().min(1).max(200),
    gpu: z.string().trim().min(1).max(200),
    ram: z.number().int().min(1).max(1024),
    ssd: z.number().int().min(1).max(100000),
    weight: optionalNumber(20),
    displaySize: optionalNumber(100),
    resolution: text(40),
    refresh: optionalNumber(1000),
    cpuBenchmark: text(120),
    cpuVersion: text(120),
    cpuScore: optionalNumber(Number.MAX_SAFE_INTEGER),
    cpuSource: sourceUrl,
    cpuAccessed: date,
    gpuBenchmark: text(120),
    gpuVersion: text(120),
    gpuScore: optionalNumber(Number.MAX_SAFE_INTEGER),
    gpuResolution: text(40),
    gpuSettings: text(300),
    gpuSource: sourceUrl,
    gpuAccessed: date,
    gpuPower: optionalNumber(2000),
    conditions: text(5000),
    cpuSourceType: z.enum(["", "review", "supplier"]).optional(),
    gpuSourceType: z.enum(["", "review", "supplier"]).optional(),
    cpuSourceName: z.string().trim().max(300).optional(),
    gpuSourceName: z.string().trim().max(300).optional(),
    cpuSourceReference: z
      .string()
      .trim()
      .max(2048)
      .refine((v) => !v || supplierReference(v))
      .optional(),
    gpuSourceReference: z
      .string()
      .trim()
      .max(2048)
      .refine((v) => !v || supplierReference(v))
      .optional(),
    evidenceMethod: z
      .enum(["direct_result", "review_crosscheck", "reference_sources"])
      .optional(),
    timeSpyTotal: z.number().int().positive().max(1e9).nullable().optional(),
    timeSpyCpu: z.number().int().positive().max(1e9).nullable().optional(),
    evidenceLocator: z.string().trim().max(1000).optional(),
    evidenceBasisUrl: sourceUrl.removeDefault().optional(),
    evidenceNote: z.string().trim().max(5000).optional(),
    issueResolutions: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9_]{1,100}$/),
            note: z.string().trim().max(5000),
            url: sourceUrl,
          })
          .strict(),
      )
      .max(100)
      .refine((v) => new Set(v.map((x) => x.id)).size === v.length)
      .optional(),
    media: z
      .array(media)
      .min(1)
      .max(5)
      .refine(
        (v) =>
          v.filter((x) => x.primary).length <= 1 &&
          new Set(v.map((x) => x.id ?? "legacy:" + x.legacyIndex)).size ===
            v.length,
      ),
  })
  .strict()
  .superRefine((form, ctx) => {
    for (const key of ["cpu", "gpu"] as const)
      if (
        form[(key + "SourceType") as "cpuSourceType"] === "review" &&
        form[(key + "SourceReference") as "cpuSourceReference"] &&
        !referenceUrl(form[(key + "SourceReference") as "cpuSourceReference"])
      )
        ctx.addIssue({
          code: "custom",
          path: [key + "SourceReference"],
          message: "Bài review cần URL HTTP/HTTPS hợp lệ.",
        });
  });
export const createSchema = formSchema.safeExtend({ sku });
export const updateSchema = formSchema.safeExtend({ version });
export const statusSchema = z.object({ version, active: z.boolean() }).strict();
export const deleteSchema = z.object({ version }).strict();
export const reviewVersionSchema = z
  .object({ version, fingerprint: z.string().regex(/^[a-f0-9]{64}$/) })
  .strict();
const legacyReviewSchema = reviewVersionSchema.extend({
  checklist: z
    .object({
      configuration: z.literal(true),
      cpu: z.literal(true),
      gpu: z.literal(true),
      conflicts: z.literal(true),
    })
    .strict(),
  note: z.string().trim().min(1).max(5000),
});
export const reviewSchema = z.union([
  legacyReviewSchema,
  reviewVersionSchema.extend({
    policy: z.literal("reference_sources_v1"),
    checklist: z.object({ reference: z.literal(true) }).strict(),
  }),
]);
const integer = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
export const listSchema = z
  .object({
    search: text(120),
    brand: text(60),
    status: z.enum(["all", "active", "inactive"]).default("all"),
    data: z.enum(["all", "missing", "pending", "verified"]).default("all"),
    page: integer(1, 100000).default(1),
    limit: integer(1, 100).default(10),
  })
  .strict();
export type ProductForm = z.infer<typeof formSchema>;
