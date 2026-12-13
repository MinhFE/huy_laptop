import type { ProductContext } from "./dialogue";
const unknown = "chưa có dữ liệu";
const number = (v: number) => new Intl.NumberFormat("vi-VN").format(v);
const money = (v: unknown) =>
  typeof v === "number" ? number(v) + " đồng" : unknown;
const unit = (v: unknown, suffix: string) =>
  typeof v === "number" ? number(v) + " " + suffix : unknown;
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : unknown);

/** Exact factual spans are selected by the model, resolved only from server data.
 * The surrounding explanation and questions remain entirely model-authored. */
export function productFacts(
  products: ProductContext[],
  needs: Record<string, unknown>,
) {
  const facts: Record<string, Record<string, string>> = {
    needs: {
      budget: money(needs.budgetVnd),
      minimumPrice: money(needs.minPriceVnd),
    },
  };
  for (const p of products) {
    const h = p.hardware ?? {},
      screen = h.display as Record<string, unknown> | undefined;
    facts[p.sku] = {
      name: p.brand + " " + p.model,
      sku: p.sku,
      brand: p.brand,
      price: money(p.priceVnd),
      currentPrice: money(
        p.currentPriceVnd ?? (p.available ? p.priceVnd : null),
      ),
      ram: unit(p.ramGb, "GB"),
      ssd:
        p.ssdGb === null
          ? unknown
          : p.ssdGb >= 1000
            ? unit(p.ssdGb / 1000, "TB")
            : unit(p.ssdGb, "GB"),
      weight: unit(p.weightKg, "kg"),
      cpu: text(p.cpu),
      gpu: text(h.gpu),
      screen: screen
        ? [
            unit(screen.diagonal_inches, "inch"),
            text(screen.resolution_px),
            unit(screen.refresh_hz, "Hz"),
          ]
            .filter((v) => v !== unknown)
            .join(", ") || unknown
        : unknown,
      availability: p.available ? "còn hàng" : "hiện không có sẵn để mua",
      technicalStatus: p.technicalChanged
        ? "thông số đã thay đổi kể từ lần gợi ý này"
        : "thông số theo lần gợi ý đã lưu",
    };
    for (const other of products) {
      if (
        other.sku === p.sku ||
        !Number.isSafeInteger(p.priceVnd) ||
        !Number.isSafeInteger(other.priceVnd)
      )
        continue;
      const difference = p.priceVnd - other.priceVnd;
      facts[p.sku]["priceDifferenceTo" + other.sku] =
        difference === 0
          ? "bằng giá"
          : `${difference > 0 ? "cao hơn" : "thấp hơn"} ${money(Math.abs(difference))}`;
    }
  }
  return facts;
}

export function renderGroundedReply(
  reply: string,
  needs: Record<string, unknown>,
  products: ProductContext[],
  references: string[],
  strict: boolean,
) {
  const facts = productFacts(products, needs);
  let stripped = reply.replace(
    /\{\{([A-Za-z0-9]+)\.([A-Za-z][A-Za-z0-9]*)\}\}/g,
    (_all, sku: string, field: string) => {
      if (
        !Object.hasOwn(facts, sku) ||
        !Object.hasOwn(facts[sku], field) ||
        (sku !== "needs" && !references.includes(sku))
      )
        throw new Error("Unknown or unattributed fact");
      const compared = field.match(/^priceDifferenceTo([A-Za-z0-9]+)$/);
      if (compared && !references.includes(compared[1]))
        throw new Error("Unattributed comparison");
      return "";
    },
  );
  if (/[{}]/.test(stripped)) throw new Error("Malformed fact reference");
  if (strict) {
    // A general answer can mention the exact established budget. It is not a
    // product-price assertion when no product is referenced; verify its value.
    if (!references.length && typeof needs.budgetVnd === "number") {
      const amount = needs.budgetVnd,
        forms = [
          money(amount),
          number(amount) + " ₫",
          number(amount / 1000000) + " triệu",
          number(amount / 1000000) + "tr",
        ];
      for (const form of forms) stripped = stripped.split(form).join("");
    }
    // Reject concrete numeric claims outside typed facts, including fabricated
    // prices, capacities, measured battery life and FPS. This is output checking,
    // never a grammar gate on the customer's natural input or requirement edits.
    if (/[0-9]/.test(stripped))
      throw new Error("Untyped numeric product claim");
    for (const p of products) {
      const names = [p.brand, p.model, p.model.split(/\s+/)[0]].filter(
        (v) => v.length >= 3,
      );
      if (
        names.some((name) =>
          stripped.toLowerCase().includes(name.toLowerCase()),
        )
      )
        throw new Error("Untyped product name");
    }
  }
  const rendered = reply.replace(
    /\{\{([A-Za-z0-9]+)\.([A-Za-z][A-Za-z0-9]*)\}\}/g,
    (_all, sku: string, field: string) => facts[sku][field],
  );
  if (rendered.length > 6000) throw new Error("Reply too long");
  return rendered;
}
