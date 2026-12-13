import { createHash } from "node:crypto";
import {
  ALGORITHM_VERSION,
  rankCandidates,
  type Candidate,
  type RankingResult,
} from "./engine";
import type { Needs } from "./validation";

export type SourceEvidence = {
  sku: string;
  technical: unknown;
  status: string;
  fingerprint: string;
  blockers: string[];
  latestReview: null | {
    id: string;
    action: string;
    technicalFingerprint: string;
    createdAt: string;
  };
};
export type RankingSnapshot = {
  schemaVersion: 1;
  algorithmVersion: string;
  id: string;
  sessionId: string;
  createdAt: string;
  needs: Needs;
  parameters: unknown;
  candidates: Candidate[];
  sourceEvidence: SourceEvidence[];
  result: RankingResult;
  ai: { status: "not_called"; model: null; promptVersion: null; tokens: null };
  checksum: string;
};
const canonical = (v: any): any =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v;
const digest = (v: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(canonical(v)))
    .digest("hex");

export function createSnapshot(
  input: Omit<
    RankingSnapshot,
    "schemaVersion" | "algorithmVersion" | "ai" | "checksum"
  >,
): RankingSnapshot {
  // Freeze JSON values, including dates and any malformed non-finite source value, at capture time.
  const body = JSON.parse(
    JSON.stringify({
      ...input,
      schemaVersion: 1,
      algorithmVersion: ALGORITHM_VERSION,
      ai: {
        status: "not_called",
        model: null,
        promptVersion: null,
        tokens: null,
      },
    }),
  );
  return { ...body, checksum: digest(body) };
}

/** Offline historical replay. A checksum detects accidental corruption, not malicious re-signing.
 * Source verdicts belong to capture time; consulting today's DB/clock would change history.
 */
export function replaySnapshot(snapshot: RankingSnapshot): RankingResult {
  if (
    snapshot.schemaVersion !== 1 ||
    snapshot.algorithmVersion !== ALGORITHM_VERSION
  )
    throw new Error("Unsupported snapshot version");
  const { checksum, ...body } = snapshot;
  if (checksum !== digest(body)) throw new Error("Snapshot checksum mismatch");
  const computed = rankCandidates(
    snapshot.needs,
    snapshot.parameters,
    snapshot.candidates,
  );
  if (digest(computed) !== digest(snapshot.result))
    throw new Error("Snapshot result does not reproduce");
  return computed;
}
