import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { z } from "zod";
import { DatabaseService } from "../database/service";
import { parse } from "../auth/validation";
import { captureRanking } from "../ranking/repository";
import { needsSchema, type Needs } from "../ranking/validation";
import { hashToken, revokeAdvisor } from "./security";
import {
  interpretDialogue,
  validateDialogue,
  canonicalNeeds,
  sameNeeds,
  DIALOGUE_VERSION,
  type DialogueOptions,
  type DialogueResult,
  type ProductContext,
} from "./dialogue";
import {
  greeting,
  outage,
  confirmedNeeds,
  summarizeNeeds,
} from "./conversation";
import { renderGroundedReply } from "./grounding";
export { greeting } from "./conversation";

export type Identity = { advisorToken?: string; authToken?: string };
type Message = {
  role: "assistant" | "user";
  text: string;
  dialogueVersion?: number;
  rankingFor?: string;
  confirmationFor?: string;
  recommendation?: { result: Result; needs: Needs };
};
const envelope = {
  sessionId: z.uuid(),
  version: z.number().int().nonnegative(),
  requestId: z.uuid(),
};
const confirmSchema = z
  .object({ ...envelope, needs: needsSchema.optional() })
  .strict();
const sendSchema = z
  .object({
    ...envelope,
    text: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .refine(
        (v) =>
          !/(sk-[a-z0-9_-]{12,}|(?:api[_ -]?key|mật khẩu|password|authorization)\s*[:=]|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i.test(
            v,
          ),
        {
          message:
            "Chỉ nhập nhu cầu laptop; không gửi mật khẩu, khóa API hoặc thông tin liên hệ.",
        },
      ),
  })
  .strict();
const stale = () =>
  new ConflictException({
    message: "Phiên tư vấn đã thay đổi. Vui lòng tải lại yêu cầu và thử lại.",
    code: "ADVISOR_STALE",
  });
const timedOut = () => new ServiceUnavailableException(outage);
const fingerprint = (raw: unknown) =>
  createHash("sha256").update(JSON.stringify(raw)).digest("hex");
const message = (text: string): Message => ({ role: "assistant", text });
const dialogueMessage = (text: string): Message => ({
  ...message(text),
  dialogueVersion: 4,
});
const vnd = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + " ₫";

function publicResult(run: Awaited<ReturnType<typeof captureRanking>>) {
  const r = run.result,
    status =
      r.status === "parameters_unavailable" || r.status === "invalid_parameters"
        ? "unavailable"
        : r.status;
  // Operational fallback only, used if model narration is unavailable after a
  // successful search. Normal dialogue and questions come from the model.
  const text =
    status === "unavailable"
      ? "Mình chưa lấy được gợi ý lúc này. Nhu cầu của bạn vẫn được lưu, bạn thử lại sau nhé."
      : status === "no_match"
        ? "Chưa có laptop đáp ứng các nhu cầu đã xác nhận. Phần giải thích đang tạm thời gián đoạn."
        : status === "insufficient_data"
          ? "Chưa đủ dữ liệu để đưa ra gợi ý theo nhu cầu đã xác nhận. Phần giải thích đang tạm thời gián đoạn."
          : `Đã tìm được ${r.items.length} laptop theo nhu cầu đã xác nhận. Bạn có thể xem danh sách bên dưới; phần giải thích đang tạm thời gián đoạn.`;
  return {
    id: run.id,
    createdAt: run.createdAt,
    status,
    message: text,
    items: r.items.map((item) => ({
      sku: item.sku,
      brand: item.brand,
      model: item.model,
      priceVnd: item.priceVnd,
      rank: item.rank,
      score: item.score,
      displayScore: item.displayScore,
      cpu: run.details[item.sku]?.cpu ?? null,
      hardware: run.details[item.sku]?.hardware ?? {},
      media: run.details[item.sku]?.media ?? [],
      values: {
        ram: item.values.ram,
        ssd: item.values.ssd,
        weight: item.values.weight,
      },
      reasons: [
        `Giá ${vnd(item.priceVnd)} nằm trong ngân sách ${vnd(r.needs.budgetVnd)}.`,
        ...(item.values.weight !== null && item.values.weight <= 1.5
          ? [
              `Khối lượng ${String(item.values.weight).replace(".", ",")} kg thuận tiện mang theo.`,
            ]
          : item.values.ssd !== null
            ? [
                `Máy có ổ SSD ${item.values.ssd >= 1000 ? item.values.ssd / 1000 + " TB" : item.values.ssd + " GB"} để lưu tài liệu và ứng dụng.`,
              ]
            : []),
        ...(r.needs.weight
          ? [
              `Khối lượng ${r.needs.weight.operator === "lt" ? "dưới" : "không quá"} ${r.needs.weight.kg} kg theo yêu cầu của bạn.`,
            ]
          : []),
      ],
    })),
  };
}
type Result = ReturnType<typeof publicResult>;
export type AdvisorState = {
  id: string;
  version: number;
  needs: Needs | null;
  pendingNeeds: Record<string, unknown> | null;
  messages: Message[];
  result: Result | null;
  chatStatus: string | null;
  canConfirm: boolean;
};
const needsKey = (needs: Record<string, unknown>) =>
  fingerprint(canonicalNeeds(needs));
const canConfirm = (row: any) =>
  row.chat_status === "ok" &&
  !!confirmedNeeds(row.pending_needs) &&
  row.messages.at(-1)?.role === "assistant" &&
  (row.messages.at(-1)?.confirmationFor === needsKey(row.pending_needs) ||
    (!row.messages.at(-1)?.dialogueVersion &&
      row.messages.at(-1)?.text === summarizeNeeds(row.pending_needs)));
function normalizeLegacy(row: any) {
  if (!row) return row;
  const last = row.messages.at(-1);
  if (
    row.pending_needs &&
    row.chat_status === "ok" &&
    last?.role === "assistant" &&
    !last.dialogueVersion &&
    /biểu mẫu|bảng bên cạnh/.test(last.text)
  )
    row = {
      ...row,
      messages: [
        ...row.messages.slice(0, -1),
        message(summarizeNeeds(row.pending_needs)),
      ],
    };
  if (
    row.needs?.confirmed &&
    row.result &&
    !row.messages.some(
      (m: Message) => m.recommendation?.result.id === row.result.id,
    )
  ) {
    const index = row.messages.findIndex(
      (m: Message) =>
        m.role === "assistant" &&
        !m.dialogueVersion &&
        m.text === row.result.message,
    );
    if (index >= 0)
      row = {
        ...row,
        messages: row.messages.map((m: Message, i: number) =>
          i === index
            ? { ...m, recommendation: { result: row.result, needs: row.needs } }
            : m,
        ),
      };
  }
  if (
    !row.pending_needs &&
    row.needs?.confirmed &&
    row.result &&
    last?.role === "assistant" &&
    last.text === row.result.message
  )
    row = { ...row, chat_status: "confirmed" };
  return row;
}
const state = (row: any): AdvisorState => ({
  id: row.id,
  version: row.revision,
  needs: row.needs,
  pendingNeeds: row.pending_needs,
  messages: row.messages.map(({ role, text }: Message) => ({ role, text })),
  result: row.result,
  chatStatus: row.chat_status ?? null,
  canConfirm: canConfirm(row),
});
const audit = (result: DialogueResult) => {
  const { turn, repairDraft, ...metadata } = result;
  return metadata;
};

@Injectable()
export class AdvisorService {
  interpret = interpretDialogue;
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}
  private async transaction<T>(
    work: (client: PoolClient) => Promise<T>,
    deadline = Date.now() + 8000,
  ): Promise<T> {
    // Retry only rolled-back DB work with a fresh snapshot. Provider calls remain
    // outside this helper, so quota contention cannot repeat an upstream request.
    for (let attempt = 0; ; attempt++) {
      if (deadline <= Date.now()) throw timedOut();
      const c = await new Promise<PoolClient>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          settled = true;
          reject(timedOut());
        }, deadline - Date.now());
        this.database.pool.connect().then(
          (client) => {
            clearTimeout(timer);
            if (settled) client.release();
            else {
              settled = true;
              resolve(client);
            }
          },
          (error) => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              reject(error);
            }
          },
        );
      });
      try {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw timedOut();
        await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
        await c.query(
          `SET LOCAL statement_timeout = '${remaining}ms'; SET LOCAL transaction_timeout = '${remaining}ms'`,
        );
        const value = await work(c);
        await c.query("COMMIT");
        return value;
      } catch (error) {
        try {
          await c.query("ROLLBACK");
        } catch {}
        if (["40001", "40P01"].includes((error as any).code)) {
          if (attempt < 11 && Date.now() + 40 < deadline) {
            await new Promise((resolve) =>
              setTimeout(resolve, 10 + Math.floor(Math.random() * 20)),
            );
            continue;
          }
          throw stale();
        }
        throw error;
      } finally {
        c.release();
      }
    }
  }
  private async binding(c: PoolClient, identity: Identity) {
    const hash = hashToken(identity.authToken);
    if (!hash) return "guest";
    const row = (
      await c.query(
        "SELECT token_hash FROM user_sessions WHERE token_hash=$1 AND expires_at>now()",
        [hash],
      )
    ).rows[0];
    return row?.token_hash ?? "guest";
  }
  private async owned(c: PoolClient, identity: Identity, lock = false) {
    const hash = hashToken(identity.advisorToken);
    if (!hash) return null;
    const binding = await this.binding(c, identity);
    return normalizeLegacy(
      (
        await c.query(
          "SELECT * FROM advisor_sessions WHERE token_hash=$1 AND auth_binding=$2 AND expires_at>now() AND revoked_at IS NULL" +
            (lock ? " FOR UPDATE" : ""),
          [hash, binding],
        )
      ).rows[0] ?? null,
    );
  }
  async get(identity: Identity) {
    return this.transaction(async (c) => {
      let row = await this.owned(c, identity, true);
      if (row?.chat_status === "processing") {
        const pending = (
          await c.query(
            "SELECT 1 FROM advisor_requests WHERE session_id=$1 AND status='pending' AND created_at>now()-interval '30 seconds' LIMIT 1",
            [row.id],
          )
        ).rowCount;
        if (!pending) {
          const captured =
            row.result &&
            !row.pending_needs &&
            row.needs?.confirmed &&
            row.messages.at(-1)?.rankingFor === row.result.id;
          const reply = captured
            ? {
                ...dialogueMessage(row.result.message),
                recommendation: { result: row.result, needs: row.needs },
              }
            : dialogueMessage(outage);
          row = (
            await c.query(
              "UPDATE advisor_sessions SET chat_status=$2,revision=revision+1,messages=$3 WHERE id=$1 RETURNING *",
              [
                row.id,
                captured ? "confirmed" : "unavailable",
                JSON.stringify([...row.messages, reply]),
              ],
            )
          ).rows[0];
          if (captured)
            await c.query(
              "UPDATE advisor_requests SET status='complete',response=$2,ai=$3 WHERE session_id=$1 AND status='pending'",
              [
                row.id,
                JSON.stringify(state(row)),
                JSON.stringify({
                  status: "unavailable",
                  failureReason: "interrupted_narration",
                  promptVersion: DIALOGUE_VERSION,
                }),
              ],
            );
          else
            await c.query(
              "UPDATE advisor_requests SET status='discarded' WHERE session_id=$1 AND status='pending'",
              [row.id],
            );
        }
      }
      return row ? state(row) : null;
    });
  }
  async start(identity: Identity, reset = false) {
    return this.transaction(async (c) => {
      const old = await this.owned(c, identity, true);
      if (old && !reset)
        return { token: identity.advisorToken!, state: state(old) };
      await revokeAdvisor(c, identity.advisorToken);
      const token = randomBytes(32).toString("base64url"),
        binding = await this.binding(c, identity);
      const row = (
        await c.query(
          "INSERT INTO advisor_sessions(id,token_hash,auth_binding,expires_at,messages) VALUES($1,$2,$3,now()+interval '7 days',$4) RETURNING *",
          [
            randomUUID(),
            hashToken(token),
            binding,
            JSON.stringify([message(greeting)]),
          ],
        )
      ).rows[0];
      return { token, state: state(row) };
    });
  }
  private async request(
    c: PoolClient,
    row: any,
    input: { sessionId: string; version: number; requestId: string },
    hash: string,
  ) {
    if (!row || row.id !== input.sessionId) throw stale();
    const prior = (
      await c.query(
        "SELECT * FROM advisor_requests WHERE session_id=$1 AND request_id=$2",
        [row.id, input.requestId],
      )
    ).rows[0];
    if (prior) {
      if (prior.fingerprint !== hash || prior.status !== "complete")
        throw stale();
      return state(row);
    }
    if (row.revision !== input.version) throw stale();
    if (row.messages.length >= 101)
      throw new HttpException(
        "Phiên tư vấn đã dài. Hãy bắt đầu tư vấn mới để tiếp tục.",
        429,
      );
    return null;
  }
  async confirm(identity: Identity, raw: unknown) {
    const input = parse(confirmSchema, raw);
    return this.turn(identity, input, "Đúng nhu cầu, gợi ý máy", true, 27000);
  }
  async send(identity: Identity, raw: unknown, timeoutMs = 27000) {
    const input = parse(sendSchema, raw);
    return this.turn(identity, input, input.text, false, timeoutMs);
  }
  private async reserveModel(c: PoolClient): Promise<DialogueResult["status"]> {
    if (!process.env.DEEPSEEK_API_KEY || !process.env.DEEPSEEK_MODEL)
      return "not_configured";
    const limit = Number(process.env.DEEPSEEK_DAILY_CALL_LIMIT ?? 0);
    if (!Number.isSafeInteger(limit) || limit < 1) return "budget_exhausted";
    const reserved = await c.query(
      "INSERT INTO advisor_ai_daily(day,calls) VALUES(CURRENT_DATE,1) ON CONFLICT(day) DO UPDATE SET calls=advisor_ai_daily.calls+1 WHERE advisor_ai_daily.calls<$1 RETURNING calls",
      [limit],
    );
    return reserved.rowCount ? "ok" : "budget_exhausted";
  }
  private async productContext(
    c: PoolClient,
    result: Result | null,
  ): Promise<ProductContext[]> {
    if (!result?.items.length) return [];
    const rows = (
      await c.query(
        "SELECT sku,brand,model,price_vnd,stock_quantity,active,deleted,document FROM products WHERE sku=ANY($1::text[])",
        [result.items.map((item) => item.sku)],
      )
    ).rows;
    return result.items.map((item) => {
      const row = rows.find((row) => row.sku === item.sku),
        visible = !!row && row.active && !row.deleted,
        h = item.hardware ?? {
          cpu: item.cpu,
          ram_gb: item.values.ram,
          ssd_gb: item.values.ssd,
          weight_kg: item.values.weight,
        };
      return {
        sku: item.sku,
        rank: item.rank,
        brand: item.brand,
        model: item.model,
        priceVnd: item.priceVnd,
        ramGb: item.values.ram,
        ssdGb: item.values.ssd,
        weightKg: item.values.weight,
        cpu: item.cpu,
        hardware: h,
        available: visible && row.stock_quantity > 0,
        currentPriceVnd: visible ? Number(row.price_vnd) : null,
        capturedAt: result.createdAt,
        technicalChanged:
          visible &&
          !!item.hardware &&
          JSON.stringify(row.document?.hardware ?? {}) !==
            JSON.stringify(item.hardware),
      };
    });
  }
  private async saveCapturedRanking(c: PoolClient, row: any, accepted: Needs) {
    const result = publicResult(await captureRanking(c, row.id, accepted));
    const messages = [
      ...row.messages.slice(0, -1),
      { ...row.messages.at(-1), rankingFor: result.id },
    ];
    return (
      await c.query(
        "UPDATE advisor_sessions SET needs=$2,pending_needs=NULL,result=$3,messages=$4 WHERE id=$1 RETURNING *",
        [
          row.id,
          JSON.stringify(accepted),
          JSON.stringify(result),
          JSON.stringify(messages),
        ],
      )
    ).rows[0];
  }
  private async callModel(
    text: string,
    current: Record<string, unknown>,
    options: DialogueOptions,
    mode: DialogueResult["status"],
    deadline: number,
  ): Promise<DialogueResult> {
    const time = Math.min(22000, deadline - Date.now() - 2000);
    if (mode !== "ok" || time <= 0)
      return {
        status: mode === "ok" ? "unavailable" : mode,
        model: null,
        promptVersion: DIALOGUE_VERSION,
        durationMs: 0,
      };
    const invoke = async (extra: DialogueOptions): Promise<DialogueResult> => {
      try {
        const result = await this.interpret(text, current, {
          ...options,
          ...extra,
          timeoutMs: Math.min(22000, deadline - Date.now() - 2000),
        });
        if (result.status === "ok")
          return {
            ...result,
            turn: validateDialogue(result.turn, text, current, options),
          };
        return result;
      } catch {
        return {
          status: "unavailable",
          validationStatus: "invalid",
          failureReason: "invalid_contract",
          model: null,
          promptVersion: DIALOGUE_VERSION,
          durationMs: 0,
        };
      }
    };
    const first = await invoke({});
    if (
      first.failureReason !== "invalid_contract" ||
      deadline - Date.now() < 4000
    )
      return first;
    // One bounded format/factual repair, outside locks and counted as another
    // provider call. Never substitute a canned semantic answer for model output.
    const repairMode = await this.transaction(
      (c) => this.reserveModel(c),
      Math.min(deadline - 2000, Date.now() + 1500),
    );
    if (repairMode !== "ok") return first;
    const repaired = await invoke({
      repair: {
        issue: first.validationIssue ?? "Invalid dialogue contract",
        draft: first.repairDraft,
      },
    });
    return {
      ...repaired,
      attempts: [first, repaired].map((r) => ({
        status: r.status,
        validationIssue: r.validationIssue,
        usage: r.usage,
      })),
    };
  }
  private async turn(
    identity: Identity,
    input: {
      sessionId: string;
      version: number;
      requestId: string;
      needs?: Needs;
    },
    text: string,
    button: boolean,
    timeoutMs: number,
  ) {
    const deadline = Date.now() + Math.min(timeoutMs, 27000),
      hash = fingerprint(input);
    const reserved = await this.transaction(
      async (c) => {
        const before = await this.owned(c, identity, true),
          replay = await this.request(c, before, input, hash);
        if (replay) return { replay };
        if (before.chat_status === "processing") throw stale();
        const retry =
          button &&
          before.chat_status === "confirmed" &&
          !before.pending_needs &&
          before.result?.status === "unavailable";
        const accepted = button
          ? confirmedNeeds(retry ? before.needs : before.pending_needs)
          : null;
        if (button && ((!retry && !canConfirm(before)) || !accepted))
          throw new BadRequestException(
            "Hãy hoàn tất và xác nhận phần tóm tắt mới nhất trong cuộc trò chuyện trước khi tìm máy.",
          );
        if (
          input.needs &&
          JSON.stringify(input.needs) !== JSON.stringify(accepted)
        )
          throw new BadRequestException(
            "Nhu cầu đã thay đổi. Hãy nhắn điều chỉnh trong cuộc trò chuyện trước khi xác nhận.",
          );
        const mode = await this.reserveModel(c);
        await c.query(
          "INSERT INTO advisor_requests(session_id,request_id,fingerprint,status) VALUES($1,$2,$3,'pending')",
          [before.id, input.requestId, hash],
        );
        let row = (
          await c.query(
            "UPDATE advisor_sessions SET revision=revision+1,messages=$2,chat_status='processing' WHERE id=$1 RETURNING *",
            [
              before.id,
              JSON.stringify([...before.messages, { role: "user", text }]),
            ],
          )
        ).rows[0];
        if (accepted) row = await this.saveCapturedRanking(c, row, accepted);
        const previous = [...(before.messages as Message[])]
          .reverse()
          .find((m) => m.recommendation)?.recommendation;
        const source = accepted
          ? row.result
          : (before.result ?? previous?.result ?? null);
        const products = await this.productContext(c, source);
        return {
          row,
          before,
          mode,
          accepted,
          products,
          recommendationNeeds:
            accepted ?? (before.result ? before.needs : previous?.needs),
        };
      },
      Math.min(deadline, Date.now() + 3000),
    );
    if (reserved.replay) return reserved.replay;
    const { before } = reserved;
    let row = reserved.row!,
      ranked = !!reserved.accepted;
    const current = ranked
      ? row.needs
      : (before.pending_needs ?? before.needs ?? {});
    let options: DialogueOptions = {
      history: row.messages.slice(0, -1),
      products: reserved.products,
      awaitingConfirmation: !ranked && canConfirm(before),
      phase: ranked ? "recommendation" : "chat",
      rankingStatus: ranked ? row.result.status : before.result?.status,
      recommendationNeeds: reserved.recommendationNeeds,
    };
    let interpreted = await this.callModel(
      text,
      current,
      options,
      reserved.mode!,
      deadline,
    );
    const audits = [audit(interpreted)];
    if (
      !ranked &&
      interpreted.status === "ok" &&
      interpreted.turn?.intent === "confirm"
    ) {
      const next = await this.transaction(
        async (c) => {
          const latest = await this.owned(c, identity, true);
          if (
            !latest ||
            latest.id !== row.id ||
            latest.revision !== row.revision
          ) {
            await c.query(
              "UPDATE advisor_requests SET status='discarded',ai=$3 WHERE session_id=$1 AND request_id=$2 AND status='pending'",
              [row.id, input.requestId, JSON.stringify(audits)],
            );
            return null;
          }
          const accepted = confirmedNeeds(current)!;
          const updated = await this.saveCapturedRanking(c, latest, accepted);
          return {
            row: updated,
            mode: await this.reserveModel(c),
            products: await this.productContext(c, updated.result),
          };
        },
        Math.min(deadline, Date.now() + 3000),
      );
      if (!next) throw stale();
      row = next.row;
      ranked = true;
      options = {
        ...options,
        products: next.products,
        awaitingConfirmation: false,
        phase: "recommendation",
        rankingStatus: row.result.status,
        recommendationNeeds: row.needs,
      };
      interpreted = await this.callModel(
        text,
        row.needs,
        options,
        next.mode,
        deadline,
      );
      audits.push(audit(interpreted));
    }
    const completed = await this.transaction(
      async (c) => {
        const latest = await this.owned(c, identity, true);
        if (
          !latest ||
          latest.id !== row.id ||
          latest.revision !== row.revision
        ) {
          await c.query(
            "UPDATE advisor_requests SET status='discarded',ai=$3 WHERE session_id=$1 AND request_id=$2 AND status='pending'",
            [row.id, input.requestId, JSON.stringify(audits)],
          );
          return null;
        }
        let pending = before.pending_needs,
          result = latest.result,
          chatStatus: string = interpreted.status,
          reply: Message;
        const modelTurn =
          interpreted.status === "ok" ? interpreted.turn : undefined;
        if (ranked) {
          pending = null;
          chatStatus = "confirmed";
          result = {
            ...result,
            message: modelTurn
              ? renderGroundedReply(
                  modelTurn.reply,
                  modelTurn.needs,
                  options.products ?? [],
                  modelTurn.referencedSkus,
                  true,
                )
              : result.message,
          };
          reply = {
            ...dialogueMessage(result.message),
            recommendation: { result, needs: latest.needs },
          };
        } else if (modelTurn) {
          const unchangedAccepted =
            !before.pending_needs &&
            before.needs?.confirmed &&
            before.result &&
            sameNeeds(modelTurn.needs, before.needs);
          // An explicit new proposal must survive even if its supported filters equal
          // the previous ranking. Otherwise the model asks for confirmation while the
          // server silently removes the snapshot the customer's next reply confirms.
          if (modelTurn.offerConfirmation) {
            pending = modelTurn.needs;
            result = null;
            chatStatus = "ok";
          } else if (unchangedAccepted) {
            pending = null;
            chatStatus = "confirmed";
          } else if (modelTurn.intent === "update") {
            pending = modelTurn.needs;
            result = null;
            chatStatus = "ok";
          } else {
            chatStatus = "ok";
            if (!pending && before.needs)
              pending = canonicalNeeds(before.needs);
          }
          reply = dialogueMessage(
            renderGroundedReply(
              modelTurn.reply,
              modelTurn.needs,
              options.products ?? [],
              modelTurn.referencedSkus,
              modelTurn.intent === "answer" && !!options.products?.length,
            ),
          );
          if (
            pending &&
            (modelTurn.offerConfirmation ||
              (modelTurn.intent === "answer" && canConfirm(before)))
          )
            reply.confirmationFor = needsKey(pending);
        } else {
          reply = dialogueMessage(outage);
        }
        const updated = (
          await c.query(
            "UPDATE advisor_sessions SET pending_needs=$2,result=$3,revision=revision+1,messages=$4,chat_status=$5 WHERE id=$1 RETURNING *",
            [
              row.id,
              pending ? JSON.stringify(pending) : null,
              result ? JSON.stringify(result) : null,
              JSON.stringify([...latest.messages, reply]),
              chatStatus,
            ],
          )
        ).rows[0];
        const response = state(updated);
        await c.query(
          "UPDATE advisor_requests SET status='complete',response=$3,ai=$4 WHERE session_id=$1 AND request_id=$2",
          [
            row.id,
            input.requestId,
            JSON.stringify(response),
            JSON.stringify({
              ...audits[0],
              ...(audits.length > 1 ? { narration: audits[1] } : {}),
            }),
          ],
        );
        return response;
      },
      Math.min(deadline, Date.now() + 3000),
    );
    if (!completed) throw stale();
    return completed;
  }
}
