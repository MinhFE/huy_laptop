// Loaded only by the development /__preview route. Never authenticates a real account.
import dataset from "../../../../data/m1/laptops.json";
export function createPreview() {
  const products = structuredClone(dataset.products);
  const cart = ["M1L001", "M1L004"].map((sku) => ({
    product: products.find((p) => p.sku === sku),
    quantity: 1,
  }));
  const account = {
    name: "Nguyễn Văn A",
    email: "khach@example.com",
    phone: "",
    address: "",
  };
  const recipient = {
    name: "Nguyễn Văn A",
    phone: "09•• ••• •••",
    address: "•••, TP. Hồ Chí Minh",
  };
  const orders = [
    {
      id: "HL-20261105-001",
      createdAt: "2026-11-05T07:30:00Z",
      status: "pending",
      payment: "paid",
      recipient,
      items: structuredClone(cart),
    },
    {
      id: "HL-20261104-002",
      createdAt: "2026-11-04T02:15:00Z",
      status: "cancelled",
      payment: "refunded",
      recipient,
      items: structuredClone(cart.slice(0, 1)),
    },
  ];
  const plain = (value) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .toLowerCase();
  const service = {
    async listProducts(query, signal) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const q = new URLSearchParams(query),
        brands = (q.get("brands") || q.get("brand") || "")
          .split(",")
          .filter(Boolean);
      let list = products.filter((p) => {
        const h = p.hardware,
          c = p.commercial;
        return (
          (!q.get("search") ||
            plain(p.brand + " " + p.model).includes(plain(q.get("search")))) &&
          (!brands.length || brands.includes(p.brand)) &&
          (!q.has("minPrice") || c.price_vnd >= Number(q.get("minPrice"))) &&
          (!q.has("maxPrice") || c.price_vnd <= Number(q.get("maxPrice"))) &&
          (!q.get("ram") || h.ram_gb >= Number(q.get("ram"))) &&
          (!q.get("ssd") || h.ssd_gb >= Number(q.get("ssd"))) &&
          (q.get("inStock") !== "true" || c.stock_quantity > 0)
        );
      });
      list.sort((a, b) =>
        q.get("sort") === "priceAsc"
          ? a.commercial.price_vnd - b.commercial.price_vnd
          : q.get("sort") === "priceDesc"
            ? b.commercial.price_vnd - a.commercial.price_vnd
            : a.model.localeCompare(b.model),
      );
      const page = Number(q.get("page") || 1),
        limit = Number(q.get("limit") || 12);
      return {
        items: list.slice((page - 1) * limit, page * limit),
        total: list.length,
        page,
        limit,
      };
    },
    async getProduct(sku, signal) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const p = products.find((p) => p.sku === sku);
      if (!p) throw new Error("Sản phẩm không còn bán hoặc không tồn tại.");
      return p;
    },
  };
  return { products, cart, account, orders, service };
}
