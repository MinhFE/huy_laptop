import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { isDeepStrictEqual } from "node:util";
import { DatabaseService } from "../database/service";
import { AuthService } from "../auth/service";
import { parse } from "../auth/validation";
import { serializeProduct } from "../catalog/serialize";
import {
  createSchema,
  updateSchema,
  statusSchema,
  deleteSchema,
  listSchema,
  reviewSchema,
  reviewVersionSchema,
  sku,
  ProductForm,
} from "./validation";
import {
  appendReview,
  cpuName,
  gpuName,
  reviewContext,
  reviewEvent,
  sourceReviewState,
  technicalFingerprint,
  technicalSnapshot,
} from "./source-review";
import { reviewEvidence, sourceIssues } from "./review-evidence";
import {
  referenceSources,
  referenceUrl,
  adoptReferenceEvidence,
  hasNonSmeEvidence,
  requiresNonSmeEvidence,
} from "./reference-policy";

const changed = () =>
  new HttpException(
    {
      code: "PRODUCT_CHANGED",
      message: "Sản phẩm đã thay đổi. Vui lòng tải lại dữ liệu trước khi lưu.",
    },
    409,
  );
@Injectable()
export class AdminProducts {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  private async tx<T>(work: (c: PoolClient) => Promise<T>) {
    const c = await this.database.pool.connect();
    try {
      await c.query("BEGIN");
      const result = await work(c);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  private async row(c: PoolClient, id: string, lock = false) {
    const r = await c.query(
      "SELECT * FROM products WHERE sku=$1 AND NOT deleted" +
        (lock ? " FOR UPDATE" : ""),
      [parse(sku, id)],
    );
    if (!r.rowCount) throw new NotFoundException("Không tìm thấy sản phẩm.");
    return r.rows[0];
  }
  private async form(
    c: PoolClient,
    row: any,
  ): Promise<ProductForm & { sku: string }> {
    const p = serializeProduct(row),
      h = p.hardware ?? {},
      b = p.benchmarks ?? {},
      cpu = b.cpu ?? {},
      gpu = b.gpu ?? {};
    const e = reviewEvidence(row);
    const sources = await c.query(
      "SELECT id,document FROM dataset_sources WHERE dataset_version=$1",
      [row.dataset_version],
    );
    const source = (v: any) =>
      sources.rows.find((x) => x.id === v.source_id)?.document ?? {};
    const refs = referenceSources({
      benchmarks: b,
      provenance: p.provenance,
      sources: Object.fromEntries(sources.rows.map((s) => [s.id, s.document])),
    });
    return {
      sku: p.sku,
      brand: p.brand,
      model: p.model,
      price: p.commercial.price_vnd,
      stock: p.commercial.stock_quantity,
      active: p.commercial.is_active,
      cpu: h.cpu ?? "",
      gpu: h.gpu ?? "",
      ram: h.ram_gb,
      ssd: h.ssd_gb,
      weight: h.weight_kg ?? null,
      displaySize: h.display?.diagonal_inches ?? null,
      resolution: h.display?.resolution_px ?? "",
      refresh: h.display?.refresh_hz ?? null,
      cpuBenchmark: cpu.name ?? "",
      cpuVersion: cpu.version ?? "",
      cpuScore: cpu.score ?? null,
      cpuSource: cpu.source_url ?? source(cpu).url ?? "",
      cpuAccessed: refs.cpu.accessedAt,
      gpuBenchmark: gpu.name ?? "",
      gpuVersion: gpu.version ?? "",
      gpuScore: gpu.score ?? null,
      gpuResolution: gpu.render_resolution_px ?? "",
      gpuSettings: gpu.settings_verification ?? "",
      gpuSource: gpu.source_url ?? source(gpu).url ?? "",
      gpuAccessed: refs.gpu.accessedAt,
      gpuPower: b.gpu_tgp_w_if_reported ?? null,
      conditions: b.conditions ?? p.provenance?.notes ?? "",
      cpuSourceType: refs.cpu.type,
      cpuSourceName: refs.cpu.name,
      cpuSourceReference: refs.cpu.reference,
      gpuSourceType: refs.gpu.type,
      gpuSourceName: refs.gpu.name,
      gpuSourceReference: refs.gpu.reference,
      evidenceMethod: e.method,
      timeSpyTotal: e.total,
      timeSpyCpu: e.cpuSubscore,
      evidenceLocator: e.locator,
      evidenceBasisUrl: e.basisUrl,
      evidenceNote: e.note,
      issueResolutions: e.resolutions,
      media: (p.media ?? []).map((m: any, i: number) => ({
        ...(m.id ? { id: m.id } : { legacyIndex: i }),
        alt: m.alt_vi ?? "",
        source: m.source_url ?? "",
        license: m.license ?? m.usage ?? "",
        primary: m.is_primary ?? i === 0,
      })),
    };
  }
  private async detail(c: PoolClient, row: any) {
    const context = await reviewContext(c, [row]),
      state = sourceReviewState(
        row,
        context.sources,
        context.latest.get(row.sku),
      );
    const history = await c.query(
      "SELECT id,action,actor_name,created_at,product_version,note,snapshot FROM product_source_reviews WHERE product_sku=$1 ORDER BY id DESC",
      [row.sku],
    );
    return {
      product: serializeProduct(row),
      form: await this.form(c, row),
      version: row.record_version,
      dataStatus: state.dataStatus,
      review: { ...state.review, history: history.rows.map(reviewEvent) },
    };
  }
  async get(token: string | undefined, id: string) {
    await this.auth.requireRole(token, "admin");
    return this.tx(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      return this.detail(c, await this.row(c, id));
    });
  }
  async list(token: string | undefined, raw: unknown) {
    await this.auth.requireRole(token, "admin");
    const q = parse(listSchema, raw);
    return this.tx(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const values: unknown[] = [],
        bind = (v: unknown) => {
          values.push(v);
          return "$" + values.length;
        },
        where = ["NOT deleted"];
      if (q.search)
        where.push(
          "unaccent(lower(sku||' '||brand||' '||model)) LIKE unaccent(lower(" +
            bind("%" + q.search.replace(/[\\%_]/g, "\\$&") + "%") +
            "))",
        );
      if (q.brand) where.push("brand=" + bind(q.brand));
      if (q.status !== "all")
        where.push("active=" + bind(q.status === "active"));
      const rows = await c.query(
        "SELECT * FROM products WHERE " +
          where.join(" AND ") +
          " ORDER BY model,sku",
        values,
      );
      const context = await reviewContext(c, rows.rows);
      const items = rows.rows
        .map((r) => ({
          ...serializeProduct(r),
          dataStatus: sourceReviewState(
            r,
            context.sources,
            context.latest.get(r.sku),
          ).dataStatus,
        }))
        .filter((r) => q.data === "all" || r.dataStatus === q.data);
      const brands = await c.query(
        "SELECT DISTINCT brand FROM products WHERE NOT deleted ORDER BY brand",
      );
      return {
        items: items.slice((q.page - 1) * q.limit, q.page * q.limit),
        total: items.length,
        page: q.page,
        limit: q.limit,
        brands: brands.rows.map((r) => r.brand),
      };
    });
  }
  private async media(
    c: PoolClient,
    form: ProductForm,
    previous: any[],
    ownerId: string,
    productSku: string,
  ) {
    const ids = form.media.flatMap((m) => (m.id ? [m.id] : []));
    const uploaded = ids.length
      ? (
          await c.query(
            "SELECT id,owner_id,product_sku,filename FROM product_media WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE",
            [ids],
          )
        ).rows
      : [];
    const result: any[] = [];
    for (const entry of form.media) {
      if (entry.id) {
        const image = uploaded.find((m) => m.id === entry.id);
        if (
          !image ||
          (image.product_sku
            ? image.product_sku !== productSku
            : image.owner_id !== ownerId)
        )
          throw new BadRequestException(
            "Ảnh không thuộc sản phẩm hoặc phiên tải lên này.",
          );
        if (!entry.alt || !entry.license)
          throw new BadRequestException(
            "Vui lòng nhập mô tả và quyền sử dụng cho từng ảnh.",
          );
        await c.query("UPDATE product_media SET product_sku=$1 WHERE id=$2", [
          productSku,
          entry.id,
        ]);
        result.push({
          id: entry.id,
          url: "/api/media/" + entry.id,
          filename: image.filename,
          kind: "product_photo",
          alt_vi: entry.alt,
          source_url: entry.source,
          license: entry.license,
          is_primary: entry.primary,
        });
        continue;
      }
      const old = previous[entry.legacyIndex!];
      if (!old || old.id)
        throw new BadRequestException("Ảnh sản phẩm không hợp lệ.");
      result.push({
        ...old,
        alt_vi: entry.alt,
        source_url: entry.source,
        license: entry.license,
        is_primary: entry.primary,
      });
    }
    if (result.length && !result.some((x) => x.is_primary))
      result[0].is_primary = true;
    return result;
  }
  private document(form: ProductForm, old: any = {}, oldForm?: ProductForm) {
    const d = structuredClone(old),
      h = d.hardware ?? {},
      b = d.benchmarks ?? {};
    const hardwareKeys = [
      "cpu",
      "gpu",
      "ram",
      "ssd",
      "weight",
      "displaySize",
      "resolution",
      "refresh",
    ] as const;
    const hardwareChanged =
      !oldForm || hardwareKeys.some((k) => form[k] !== oldForm[k]);
    // An untouched imported record may omit optional fields: a price/photo edit must preserve that snapshot.
    const hardware = hardwareChanged
      ? {
          ...h,
          cpu: form.cpu,
          gpu: form.gpu,
          ram_gb: form.ram,
          ssd_gb: form.ssd,
          weight_kg: form.weight,
          display: {
            ...h.display,
            diagonal_inches: form.displaySize,
            resolution_px: form.resolution || null,
            refresh_hz: form.refresh,
          },
        }
      : h;
    const benchKeys = [
      "cpuBenchmark",
      "cpuVersion",
      "cpuScore",
      "cpuSource",
      "cpuAccessed",
      "gpuBenchmark",
      "gpuVersion",
      "gpuScore",
      "gpuResolution",
      "gpuSettings",
      "gpuSource",
      "gpuAccessed",
      "gpuPower",
      "conditions",
    ] as const;
    const benchChanged =
      !oldForm || benchKeys.some((k) => form[k] !== oldForm[k]);
    const referenceKeys = [
      "cpuSourceType",
      "cpuSourceName",
      "cpuSourceReference",
      "gpuSourceType",
      "gpuSourceName",
      "gpuSourceReference",
    ] as const;
    const referenceChanged = referenceKeys.some(
      (k) => form[k] !== undefined && form[k] !== oldForm?.[k],
    );
    const evidenceKeys = {
      evidenceMethod: "method",
      timeSpyTotal: "total",
      timeSpyCpu: "cpuSubscore",
      evidenceLocator: "locator",
      evidenceBasisUrl: "basisUrl",
      evidenceNote: "note",
      issueResolutions: "resolutions",
    } as const;
    // JSONB object key order is not a data change; resolution array order remains significant.
    const changedEvidence = (key: keyof typeof evidenceKeys) =>
      form[key] !== undefined && !isDeepStrictEqual(form[key], oldForm?.[key]);
    const substantiveEvidenceChanged = Object.keys(evidenceKeys).some(
      (key) =>
        key !== "evidenceMethod" &&
        changedEvidence(key as keyof typeof evidenceKeys),
    );
    const technicalChanged =
      hardwareChanged ||
      benchChanged ||
      referenceChanged ||
      substantiveEvidenceChanged ||
      (!!oldForm &&
        (form.brand !== oldForm.brand || form.model !== oldForm.model));
    // The new form always sends its method. Merely viewing/saving an old record must not migrate its evidence.
    const adoptReference =
      form.evidenceMethod === "reference_sources" && technicalChanged;
    const referenceMode =
      adoptReference || oldForm?.evidenceMethod === "reference_sources";
    const evidenceChanged =
      substantiveEvidenceChanged ||
      referenceChanged ||
      adoptReference ||
      (changedEvidence("evidenceMethod") &&
        form.evidenceMethod !== "reference_sources");
    const cpuIdentityChanged = !!oldForm && form.cpu !== oldForm.cpu,
      gpuIdentityChanged = !!oldForm && form.gpu !== oldForm.gpu;
    const refs = {} as ReturnType<typeof referenceSources>;
    for (const key of ["cpu", "gpu"] as const) {
      const typeKey = (key + "SourceType") as "cpuSourceType",
        nameKey = (key + "SourceName") as "cpuSourceName",
        refKey = (key + "SourceReference") as "cpuSourceReference",
        urlKey = (key + "Source") as "cpuSource",
        dateKey = (key + "Accessed") as "cpuAccessed";
      let reference = form[refKey] ?? oldForm?.[refKey] ?? form[urlKey];
      if (
        oldForm &&
        form[refKey] === undefined &&
        form[urlKey] !== oldForm[urlKey]
      )
        reference = form[urlKey];
      const replaced = key === "cpu" ? cpuIdentityChanged : gpuIdentityChanged;
      refs[key] = {
        type: form[typeKey] ?? oldForm?.[typeKey] ?? "",
        name: form[nameKey] ?? oldForm?.[nameKey] ?? "",
        reference,
        accessedAt: form[dateKey],
      };
      if (referenceMode && replaced && reference === oldForm?.[refKey])
        refs[key] = { type: "", name: "", reference: "", accessedAt: "" };
    }
    if (
      evidenceChanged ||
      (referenceMode &&
        (cpuIdentityChanged || gpuIdentityChanged || benchChanged))
    ) {
      const evidence: any = {
        ...d.provenance?.review_evidence,
        ...reviewEvidence({ document: d }),
      };
      for (const [key, target] of Object.entries(evidenceKeys)) {
        const value = form[key as keyof typeof evidenceKeys];
        if (
          value !== undefined &&
          (key !== "evidenceMethod" ||
            value !== "reference_sources" ||
            referenceMode)
        )
          evidence[target] = value;
      }
      if (adoptReference) evidence.method = "reference_sources";
      const cpuBasisChanged =
        oldForm &&
        (cpuIdentityChanged ||
          (
            [
              "cpuScore",
              "cpuVersion",
              "cpuBenchmark",
              "cpuSource",
              "cpuSourceReference",
            ] as const
          ).some(
            (key) => form[key] !== undefined && form[key] !== oldForm[key],
          ));
      if (
        referenceMode &&
        oldForm &&
        form.evidenceNote !== undefined &&
        form.evidenceNote !== oldForm.evidenceNote
      )
        delete evidence.cpuNonSmeProofStale;
      // Preserve the shared explanation (including unrelated conflict resolutions); only the old CPU proof expires.
      if (
        referenceMode &&
        cpuBasisChanged &&
        requiresNonSmeEvidence(form.cpu, form.cpuVersion) &&
        hasNonSmeEvidence(oldForm?.evidenceNote) &&
        (form.evidenceNote ?? oldForm?.evidenceNote) === oldForm?.evidenceNote
      )
        evidence.cpuNonSmeProofStale = true;
      if (referenceMode || referenceChanged) evidence.referenceSources = refs;
      d.provenance = { ...d.provenance, review_evidence: evidence };
    }
    let benchmarks = b;
    if (
      benchChanged ||
      cpuIdentityChanged ||
      gpuIdentityChanged ||
      (referenceMode && referenceChanged)
    ) {
      const cpuChanged =
        !oldForm ||
        benchKeys
          .filter((k) => k.startsWith("cpu"))
          .some((k) => form[k] !== oldForm[k]);
      const gpuChanged =
        !oldForm ||
        benchKeys
          .filter((k) => k.startsWith("gpu") && k !== "gpuPower")
          .some((k) => form[k] !== oldForm[k]);
      const unknown = {
        name: null,
        version: null,
        score: null,
        source_url: null,
        accessed_at: null,
      };
      // Keep explicit restrictions for the same CPU; old positive compatibility claims do not certify a new result.
      const cpuRestrictions = !cpuIdentityChanged
        ? {
            ...(b.cpu?.sme_enabled === true ? { sme_enabled: true } : {}),
            ...(b.cpu?.compatibility_group &&
            b.cpu.compatibility_group !== "geekbench_6_1_to_6_3_without_SME"
              ? { compatibility_group: b.cpu.compatibility_group }
              : {}),
          }
        : {};
      benchmarks = {
        ...b,
        cpu: cpuChanged
          ? {
              ...cpuRestrictions,
              name: form.cpuBenchmark || null,
              metric: cpuName(form.cpuBenchmark) ? "multi_core" : null,
              version: form.cpuVersion || null,
              score: form.cpuScore,
              source_url: form.cpuSource || null,
              accessed_at: form.cpuAccessed || null,
            }
          : cpuIdentityChanged
            ? { ...unknown }
            : b.cpu,
        gpu: gpuChanged
          ? {
              name: form.gpuBenchmark || null,
              metric: gpuName(form.gpuBenchmark) ? "graphics" : null,
              version: form.gpuVersion || null,
              score: form.gpuScore,
              render_resolution_px: form.gpuResolution || null,
              settings_verification: form.gpuSettings || null,
              source_url: form.gpuSource || null,
              accessed_at: form.gpuAccessed || null,
            }
          : gpuIdentityChanged
            ? {
                ...unknown,
                render_resolution_px: null,
                settings_verification: null,
              }
            : b.gpu,
        gpu_tgp_w_if_reported:
          gpuIdentityChanged && form.gpuPower === oldForm?.gpuPower
            ? null
            : form.gpuPower,
        conditions: form.conditions,
      };
      if (referenceMode) {
        for (const key of ["cpu", "gpu"] as const) {
          const relevantChanged =
            (key === "cpu" ? cpuChanged : gpuChanged) ||
            referenceKeys
              .filter((k) => k.startsWith(key))
              .some((k) => form[k] !== undefined && form[k] !== oldForm?.[k]);
          const identityChanged =
            key === "cpu" ? cpuIdentityChanged : gpuIdentityChanged;
          const scoreKey = key === "cpu" ? "cpuScore" : "gpuScore",
            nameKey = key === "cpu" ? "cpuBenchmark" : "gpuBenchmark";
          const scoreChanged = !oldForm || form[scoreKey] !== oldForm[scoreKey],
            nameChanged = !!oldForm && form[nameKey] !== oldForm[nameKey];
          const validName =
            key === "cpu" ? cpuName(form[nameKey]) : gpuName(form[nameKey]);
          const canonicalize = !oldForm
            ? !form[nameKey] || validName
            : (scoreChanged || nameChanged) &&
              (validName || (scoreChanged && !nameChanged));
          if (relevantChanged || identityChanged) {
            const replacement =
              !oldForm || scoreChanged || nameChanged || identityChanged;
            // Nonreplacement edits retain all imported facts, not just the subset of fields exposed by the form.
            const measure = replacement
              ? { ...benchmarks[key] }
              : { ...b[key] };
            if (!replacement) {
              const fields =
                key === "cpu"
                  ? ([["cpuVersion", "version"]] as const)
                  : ([
                      ["gpuVersion", "version"],
                      ["gpuResolution", "render_resolution_px"],
                      ["gpuSettings", "settings_verification"],
                    ] as const);
              for (const [field, target] of fields)
                if (form[field] !== oldForm[field])
                  measure[target] = form[field] || null;
            }
            // Fixed UI labels describe newly entered scores; explicit incompatible API labels stay incompatible.
            if (canonicalize) {
              measure.name =
                key === "cpu" ? "Geekbench 6" : "3DMark Time Spy Graphics";
              measure.metric = key === "cpu" ? "multi_core" : "graphics";
            }
            if (key === "gpu" && scoreChanged && oldForm) {
              // These optional legacy fields are hidden in V1.5. A replacement measurement cannot inherit their old claims.
              if (form.gpuVersion === oldForm.gpuVersion)
                measure.version = null;
              if (form.gpuResolution === oldForm.gpuResolution)
                measure.render_resolution_px = null;
              if (form.gpuSettings === oldForm.gpuSettings)
                measure.settings_verification = null;
            }
            const referenceKey =
                key === "cpu" ? "cpuSourceReference" : "gpuSourceReference",
              dateKey = key === "cpu" ? "cpuAccessed" : "gpuAccessed";
            const sourceChanged =
              !oldForm || refs[key].reference !== oldForm[referenceKey];
            if (replacement || sourceChanged) {
              measure.source_url = referenceUrl(refs[key].reference)
                ? refs[key].reference
                : null;
              delete measure.source_id;
            }
            if (
              replacement ||
              sourceChanged ||
              refs[key].accessedAt !== oldForm?.[dateKey]
            )
              measure.accessed_at = refs[key].accessedAt || null;
            benchmarks[key] = measure;
          }
        }
      }
      // A different chip never inherits the previous chip's score merely because a URL/name/date changed too.
      if (cpuIdentityChanged && form.cpuScore === oldForm?.cpuScore)
        benchmarks.cpu = { ...benchmarks.cpu, score: null };
      if (gpuIdentityChanged && form.gpuScore === oldForm?.gpuScore)
        benchmarks.gpu = { ...benchmarks.gpu, score: null };
    }
    return {
      ...d,
      brand: form.brand,
      model: form.model,
      hardware,
      benchmarks,
      quality:
        hardwareChanged || benchChanged || evidenceChanged
          ? {
              ...d.quality,
              m1_data_acceptance: "pending",
              six_numeric_criteria_present: !!(
                benchmarks.cpu?.score &&
                benchmarks.gpu?.score &&
                form.ram &&
                form.ssd &&
                form.weight
              ),
              issues: [
                ...new Set([
                  ...(d.quality?.issues ?? []),
                  "admin_data_requires_source_review",
                ]),
              ],
            }
          : d.quality,
      commercial: {
        ...d.commercial,
        currency: "VND",
        price_vnd: form.price,
        stock_quantity: form.stock,
        is_active: form.active,
        is_deleted: false,
      },
    };
  }
  async create(token: string | undefined, raw: unknown) {
    const user = await this.auth.requireRole(token, "admin"),
      input = parse(createSchema, raw);
    if (input.issueResolutions?.length)
      throw new BadRequestException("Vấn đề nguồn không thuộc sản phẩm.");
    try {
      return await this.tx(async (c) => {
        const document = this.document(input);
        document.sku = input.sku;
        document.record_version = 1;
        await c.query(
          "INSERT INTO products(sku,brand,model,price_vnd,stock_quantity,active,deleted,record_version,document,dataset_version) VALUES($1,$2,$3,$4,$5,$6,false,1,$7,$8)",
          [
            input.sku,
            input.brand,
            input.model,
            input.price,
            input.stock,
            input.active,
            JSON.stringify(document),
            "admin",
          ],
        );
        document.media = await this.media(c, input, [], user.id, input.sku);
        const r = await c.query(
          "UPDATE products SET document=$1 WHERE sku=$2 RETURNING *",
          [JSON.stringify(document), input.sku],
        );
        return this.detail(c, r.rows[0]);
      });
    } catch (e) {
      if ((e as any).code === "23505")
        throw new ConflictException("SKU đã tồn tại. Vui lòng chọn mã khác.");
      throw e;
    }
  }
  async update(token: string | undefined, id: string, raw: unknown) {
    const user = await this.auth.requireRole(token, "admin"),
      input = parse(updateSchema, raw);
    return this.tx(async (c) => {
      const row = await this.row(c, id, true);
      if (row.record_version !== input.version) throw changed();
      const issueIds = new Set(sourceIssues(row).map((i) => i.id));
      if (input.issueResolutions?.some((r) => !issueIds.has(r.id)))
        throw new BadRequestException("Vấn đề nguồn không thuộc sản phẩm.");
      const context = await reviewContext(c, [row], true),
        latest = context.latest.get(row.sku);
      const oldForm = await this.form(c, row),
        document = this.document(input, row.document, oldForm);
      document.media = await this.media(
        c,
        input,
        row.document.media ?? [],
        user.id,
        id,
      );
      const nextRow = {
        ...row,
        brand: input.brand,
        model: input.model,
        document,
      };
      const invalidate =
        latest?.action === "verify" &&
        technicalFingerprint(technicalSnapshot(nextRow, context.sources)) !==
          latest.technical_fingerprint;
      if (invalidate)
        document.quality = {
          ...document.quality,
          m1_data_acceptance: "pending",
        };
      const r = await c.query(
        "UPDATE products SET brand=$1,model=$2,price_vnd=$3,stock_quantity=$4,active=$5,document=$6,record_version=record_version+1 WHERE sku=$7 RETURNING *",
        [
          input.brand,
          input.model,
          input.price,
          input.stock,
          input.active,
          JSON.stringify(document),
          id,
        ],
      );
      if (invalidate)
        await appendReview(
          c,
          r.rows[0],
          "invalidate",
          user,
          context.sources,
          "Thông số hoặc nguồn đã thay đổi; cần kiểm tra lại.",
        );
      return this.detail(c, r.rows[0]);
    });
  }
  async verifySource(token: string | undefined, id: string, raw: unknown) {
    const user = await this.auth.requireRole(token, "admin"),
      input = parse(reviewSchema, raw);
    return this.tx(async (c) => {
      const row = await this.row(c, id, true);
      if (row.record_version !== input.version) throw changed();
      const context = await reviewContext(c, [row], true),
        state = sourceReviewState(
          row,
          context.sources,
          context.latest.get(row.sku),
        );
      if (input.fingerprint !== state.review.fingerprint) throw changed();
      if (state.review.current)
        throw new BadRequestException(
          "Bản ghi hiện tại đã được kiểm tra nguồn.",
        );
      const reference = "policy" in input,
        eligibility = reference ? state.review.reference : state.review;
      if (!eligibility.eligible)
        throw new BadRequestException(
          "Chưa đủ căn cứ để xác nhận. " + eligibility.blockers[0].message,
        );
      const adopted = reference
        ? adoptReferenceEvidence(row.document, state.snapshot)
        : row.document;
      const note = reference
        ? reviewEvidence({ document: adopted }).note ||
          "Đã đối chiếu đúng cấu hình, loại điểm và nguồn tham khảo."
        : input.note;
      await appendReview(
        c,
        { ...row, document: adopted },
        "verify",
        user,
        context.sources,
        note,
        input.checklist,
      );
      const document = {
        ...adopted,
        quality: { ...adopted.quality, m1_data_acceptance: "accepted" },
      };
      const r = await c.query(
        "UPDATE products SET document=$1,record_version=record_version+1 WHERE sku=$2 RETURNING *",
        [JSON.stringify(document), id],
      );
      return this.detail(c, r.rows[0]);
    });
  }
  async reopenSource(token: string | undefined, id: string, raw: unknown) {
    const user = await this.auth.requireRole(token, "admin"),
      input = parse(reviewVersionSchema, raw);
    return this.tx(async (c) => {
      const row = await this.row(c, id, true);
      if (row.record_version !== input.version) throw changed();
      const context = await reviewContext(c, [row], true),
        state = sourceReviewState(
          row,
          context.sources,
          context.latest.get(row.sku),
        );
      if (input.fingerprint !== state.review.fingerprint) throw changed();
      if (!state.review.current)
        throw new BadRequestException(
          "Bản ghi hiện tại chưa được xác nhận nguồn.",
        );
      await appendReview(
        c,
        row,
        "reopen",
        user,
        context.sources,
        "Quản trị viên yêu cầu kiểm tra lại nguồn.",
      );
      const document = {
        ...row.document,
        quality: { ...row.document.quality, m1_data_acceptance: "pending" },
      };
      const r = await c.query(
        "UPDATE products SET document=$1,record_version=record_version+1 WHERE sku=$2 RETURNING *",
        [JSON.stringify(document), id],
      );
      return this.detail(c, r.rows[0]);
    });
  }
  async status(token: string | undefined, id: string, raw: unknown) {
    await this.auth.requireRole(token, "admin");
    const input = parse(statusSchema, raw);
    return this.tx(async (c) => {
      const row = await this.row(c, id, true);
      if (row.record_version !== input.version) throw changed();
      const r = await c.query(
        "UPDATE products SET active=$1,record_version=record_version+1 WHERE sku=$2 RETURNING *",
        [input.active, id],
      );
      return this.detail(c, r.rows[0]);
    });
  }
  async remove(token: string | undefined, id: string, raw: unknown) {
    await this.auth.requireRole(token, "admin");
    const input = parse(deleteSchema, raw);
    return this.tx(async (c) => {
      const row = await this.row(c, id, true);
      if (row.record_version !== input.version) throw changed();
      await c.query(
        "UPDATE products SET deleted=true,active=false,record_version=record_version+1 WHERE sku=$1",
        [id],
      );
      return { deleted: true };
    });
  }
}
