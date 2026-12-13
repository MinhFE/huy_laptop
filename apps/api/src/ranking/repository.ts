import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { reviewContext, sourceReviewState } from "../admin/source-review";
import { ALGORITHM_VERSION, rankCandidates, type Candidate } from "./engine";
import { createSnapshot, type SourceEvidence } from "./snapshot";
import { needsSchema } from "./validation";

const numeric = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const object = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/** Internal backend operation; no public endpoint. Future chat integration owns session access.
 * Caller supplies a server-issued session UUID, never an arbitrary owner from an HTTP body.
 */
export async function runRanking(pool: Pool, session: string, input: unknown) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const run = await captureRanking(client, session, input);
    await client.query("COMMIT");
    return run;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Caller owns a REPEATABLE READ transaction; save its session changes in that same transaction. */
export async function captureRanking(
  client: PoolClient,
  session: string,
  input: unknown,
) {
  const sessionId = z.uuid().parse(session),
    needs = needsSchema.parse(input);
  const parameterRow = (
    await client.query(
      "SELECT document FROM ranking_parameters WHERE singleton=true",
    )
  ).rows[0];
  const parameters = parameterRow?.document ?? null;
  const rows = (
    await client.query(
      "SELECT sku,brand,model,price_vnd,stock_quantity,active,deleted,record_version,document,dataset_version FROM products ORDER BY sku",
    )
  ).rows;
  const context = await reviewContext(client, rows);
  const sourceEvidence: SourceEvidence[] = [],
    candidates: Candidate[] = [];
  for (const raw of rows) {
    const row = { ...raw, document: object(raw.document) ? raw.document : {} };
    const latest = context.latest.get(row.sku),
      state = sourceReviewState(row, context.sources, latest),
      h = state.snapshot.hardware,
      b = state.snapshot.benchmarks;
    candidates.push({
      sku: row.sku,
      brand: row.brand,
      model: row.model,
      recordVersion: row.record_version,
      datasetVersion: row.dataset_version,
      active: row.active,
      deleted: row.deleted,
      stock: row.stock_quantity,
      priceVnd: numeric(Number(row.price_vnd)),
      values: {
        cpu: numeric(b.cpu?.score),
        gpu: numeric(b.gpu?.score),
        ram: numeric(h.ram_gb),
        ssd: numeric(h.ssd_gb),
        weight: numeric(h.weight_kg),
      },
      source: {
        status: state.dataStatus,
        fingerprint: state.review.fingerprint,
        reviewId: state.review.current?.id ?? null,
      },
    });
    sourceEvidence.push({
      sku: row.sku,
      technical: state.snapshot,
      status: state.dataStatus,
      fingerprint: state.review.fingerprint,
      blockers: state.review.blockers.map((b) => b.field),
      latestReview: latest
        ? {
            id: String(latest.id),
            action: latest.action,
            technicalFingerprint: latest.technical_fingerprint,
            createdAt: new Date(latest.created_at).toISOString(),
          }
        : null,
    });
  }
  const id = randomUUID(),
    createdAt = new Date().toISOString(),
    result = rankCandidates(needs, parameters, candidates);
  const snapshot = createSnapshot({
    id,
    sessionId,
    createdAt,
    needs,
    parameters,
    candidates,
    sourceEvidence,
    result,
  });
  await client.query(
    "INSERT INTO ranking_runs(id,session_id,created_at,algorithm_version,snapshot) VALUES($1,$2,$3,$4,$5)",
    [id, sessionId, createdAt, ALGORITHM_VERSION, JSON.stringify(snapshot)],
  );
  const details = Object.fromEntries(
    rows.map((row) => [
      row.sku,
      {
        cpu: row.document?.hardware?.cpu ?? null,
        hardware: row.document?.hardware ?? {},
        media: row.document?.media ?? [],
      },
    ]),
  );
  return { id, createdAt, result, details };
}
