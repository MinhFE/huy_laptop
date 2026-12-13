export const numericProductFields = [
  "price",
  "stock",
  "ram",
  "ssd",
  "weight",
  "displaySize",
  "refresh",
  "cpuScore",
  "gpuScore",
  "gpuPower",
  "timeSpyTotal",
  "timeSpyCpu",
];
const textFields = [
  "sku",
  "brand",
  "model",
  "cpu",
  "gpu",
  "resolution",
  "cpuBenchmark",
  "cpuVersion",
  "cpuSource",
  "cpuAccessed",
  "gpuBenchmark",
  "gpuVersion",
  "gpuResolution",
  "gpuSettings",
  "gpuSource",
  "gpuAccessed",
  "conditions",
  "evidenceLocator",
  "evidenceBasisUrl",
  "evidenceNote",
  "cpuSourceType",
  "cpuSourceName",
  "cpuSourceReference",
  "gpuSourceType",
  "gpuSourceName",
  "gpuSourceReference",
];
const technicalFields = [
  "brand",
  "model",
  "cpu",
  "gpu",
  "ram",
  "ssd",
  "weight",
  "displaySize",
  "resolution",
  "refresh",
  "cpuVersion",
  "cpuScore",
  "cpuAccessed",
  "gpuScore",
  "gpuAccessed",
  "cpuSourceType",
  "cpuSourceName",
  "cpuSourceReference",
  "gpuSourceType",
  "gpuSourceName",
  "gpuSourceReference",
  "evidenceNote",
];
const editableFields = ["sku", "price", "stock", "active", ...technicalFields];
const payloadFields = [
  ...textFields,
  ...numericProductFields,
  "active",
  "issueResolutions",
];
const mediaPayload = (items) =>
  (items ?? []).map(({ id, legacyIndex, alt, source, license, primary }) => ({
    ...(id ? { id } : { legacyIndex }),
    alt,
    source,
    license,
    primary,
  }));
const normalize = (key, value) =>
  numericProductFields.includes(key)
    ? value === "" || value == null
      ? null
      : Number(value)
    : key === "active"
      ? !!value
      : (value ?? "");

export function initialProductForm() {
  return {
    ...Object.fromEntries(
      [...textFields, ...numericProductFields].map((key) => [
        key,
        key === "stock" ? 0 : "",
      ]),
    ),
    cpuBenchmark: "Geekbench 6",
    gpuBenchmark: "3DMark Time Spy Graphics",
    active: false,
    media: [],
    evidenceMethod: "reference_sources",
    issueResolutions: [],
  };
}
export function productFormFromDetail(detail) {
  return {
    ...initialProductForm(),
    ...detail.form,
    media: (detail.form.media ?? []).map((item, index) => ({
      ...item,
      url: detail.product.media[index]?.url,
      filename: detail.product.media[index]?.filename,
    })),
  };
}
export function productPayload(draft) {
  return {
    ...Object.fromEntries(
      payloadFields
        .filter((key) => key in draft)
        .map((key) => [
          key,
          numericProductFields.includes(key)
            ? normalize(key, draft[key])
            : draft[key],
        ]),
    ),
    evidenceMethod: "reference_sources",
    media: mediaPayload(draft.media),
  };
}
export function productChanges(draft, saved) {
  if (!draft || !saved) return { dirty: false, technicalChanged: false };
  const changed = (key) =>
    normalize(key, draft[key]) !== normalize(key, saved[key]);
  return {
    dirty:
      editableFields.some(changed) ||
      JSON.stringify(mediaPayload(draft.media)) !==
        JSON.stringify(mediaPayload(saved.media)),
    technicalChanged: technicalFields.some(changed),
  };
}
export function referenceHref(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
