import test, { after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true, watch: null },
  appType: "custom",
});
after(() => server.close());
const { default: SourceReview } = await server.ssrLoadModule(
  "/src/components/admin/SourceReview.jsx",
);
const { EvidenceDetails } = await server.ssrLoadModule(
  "/src/components/admin/ReviewEvidence.jsx",
);

test("reference confirmation with no saved explanation does not present the generated event attestation as a user note", () => {
  const current = {
    id: "1",
    actorName: "Admin",
    createdAt: "2026-11-19T09:00:00Z",
    note: "Đã đối chiếu đúng cấu hình, loại điểm và nguồn tham khảo.",
    evidence: {
      method: "reference_sources",
      note: "",
      cpuScore: 12000,
      graphics: 8000,
      referenceSources: {},
    },
  };
  const detail = {
    form: { brand: "Fixture", model: "Laptop" },
    review: {
      current,
      reference: { eligible: true, blockers: [], evidence: current.evidence },
      history: [],
    },
  };
  const html = renderToStaticMarkup(
    React.createElement(SourceReview, { detail }),
  );
  assert.match(html, /Biên bản xác nhận/);
  assert.doesNotMatch(html, /reference-saved-note/);
  assert.doesNotMatch(html, /Ghi chú đối chiếu:/);
  current.evidence.note = "A saved explanation";
  const withNote = renderToStaticMarkup(
    React.createElement(SourceReview, { detail }),
  );
  assert.match(withNote, /A saved explanation/);
  current.evidence = { method: "direct_result", note: "" };
  current.note = "Legacy event note";
  const legacy = renderToStaticMarkup(
    React.createElement(SourceReview, { detail }),
  );
  assert.match(legacy, /Legacy event note/);
});

test("legacy direct-result history displays the stored scores, versions and source URLs without review inference", () => {
  const evidence = {
    method: "direct_result",
    cpuScore: 12345,
    cpuVersion: "6.2.2",
    graphics: 6789,
    gpuVersion: "1.2",
    gpuResolution: "2560x1440",
    sources: {
      cpu: "https://example.test/cpu-result",
      gpu: "https://example.test/gpu-result",
    },
    note: "Original result record",
  };
  const html = renderToStaticMarkup(
    React.createElement(EvidenceDetails, { evidence }),
  );
  for (const value of [
    "12345",
    "6789",
    "6.2.2",
    "1.2",
    "2560x1440",
    "https://example.test/cpu-result",
    "https://example.test/gpu-result",
    "Original result record",
  ])
    assert.ok(html.includes(value), value);
  assert.doesNotMatch(html, /evidence-inference/);
  assert.doesNotMatch(html, /Time Spy CPU/);
});
