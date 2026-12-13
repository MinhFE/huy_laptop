import { z } from "zod";

export const groups = ["office_study", "programming", "gaming"] as const;
export const criteria = [
  "cpu",
  "gpu",
  "ram",
  "ssd",
  "weight",
  "price",
] as const;
export const normalizeBrand = (s: string) =>
  s.normalize("NFC").trim().toLowerCase();
const positive = z.number().positive().max(Number.MAX_SAFE_INTEGER);
const integer = positive.int();
const text = z.string().trim().min(1).max(5000);
const sourceUrl = z
  .string()
  .max(2048)
  .refine((s) => {
    try {
      const u = new URL(s);
      return (
        ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
      );
    } catch {
      return false;
    }
  });
export const needsSchema = z
  .object({
    confirmed: z.literal(true),
    budgetVnd: integer,
    purpose: z.enum(groups),
    minPriceVnd: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    brands: z
      .array(z.string().trim().min(1).max(60))
      .max(20)
      .default([])
      .transform((v) => [...new Set(v.map(normalizeBrand))].sort()),
    minRamGb: integer.optional(),
    minSsdGb: integer.optional(),
    weight: z
      .object({ operator: z.enum(["lt", "lte"]), kg: positive })
      .strict()
      .optional(),
    unresolved: z.array(z.string()).max(0).default([]),
  })
  .strict()
  .refine((v) => v.minPriceVnd === undefined || v.minPriceVnd <= v.budgetVnd, {
    message: "Minimum price exceeds budget",
  });
export type Needs = z.infer<typeof needsSchema>;
const targets = z
  .object({
    cpu: positive,
    gpu: positive,
    ram: positive,
    ssd: positive,
    weight: positive,
  })
  .strict();
const profile = z
  .object({
    group: z.enum(groups),
    label_vi: text,
    anchor_sku: z.string().regex(/^[A-Z0-9]{1,40}$/),
    source_id: text,
    source_url: sourceUrl,
    targets,
    selection_basis: text,
    value_basis: text,
    test_profile: text,
    source_acceptance: z.literal("verified"),
  })
  .strict();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const parametersSchema = z
  .object({
    schema_version: z.literal(1),
    version: z.string().regex(/^[A-Za-z0-9._-]{1,120}$/),
    status: z.literal("accepted_experimental_m1"),
    active: z.literal(true),
    dataset_sha256: hash,
    evidence_sha256: hash,
    units: z
      .object({
        cpu: z.literal("Geekbench_6_multi_core_points"),
        gpu: z.literal("Time_Spy_graphics_points"),
        ram: z.literal("GB_nominal"),
        ssd: z.literal("GB_nominal_1TB_equals_1000GB"),
        weight: z.literal("kg_excluding_charger"),
        price: z.literal("VND_integer"),
      })
      .strict(),
    weighting: z
      .object({
        criteria: z
          .array(z.enum(criteria))
          .length(6)
          .refine((v) => new Set(v).size === 6),
        numerator: z.literal(1),
        denominator: z.literal(6),
      })
      .strict(),
    semantics: text,
    acceptance: z
      .object({ accepted_at: z.iso.datetime(), basis: text })
      .strict(),
    profiles: z
      .array(profile)
      .length(3)
      .refine((v) => new Set(v.map((p) => p.group)).size === 3),
  })
  .strict();
export type Parameters = z.infer<typeof parametersSchema>;
