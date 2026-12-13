import { createHash, randomBytes } from "node:crypto";
import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { DatabaseService } from "../database/service";
import { AuthService, Account } from "../auth/service";
import { parse } from "../auth/validation";
import { serializeProduct } from "../catalog/serialize";
import {
  addSchema,
  checkoutSchema,
  quantitySchema,
  skuSchema,
  transitionSchema,
  adminOrderQuery,
} from "./validation";
type Queryable = Pick<PoolClient, "query">;
type Cart = {
  items: { product: Record<string, any>; quantity: number }[];
  version: number;
};
type Order = {
  id: string;
  createdAt: string;
  status: string;
  payment: string;
  recipient: Record<string, string>;
  items: Cart["items"];
  total: number;
  events: {
    from: string | null;
    to: string;
    actorId: string;
    reason: string | null;
    createdAt: string;
  }[];
};
type Outcome = { status: number; body: Record<string, any> };

@Injectable()
export class CommerceService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  private async transaction<T>(work: (client: PoolClient) => Promise<T>) {
    const client = await this.database.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  private async lockCart(client: Queryable, userId: string) {
    await client.query(
      "INSERT INTO carts(user_id) VALUES($1) ON CONFLICT DO NOTHING",
      [userId],
    );
    await client.query(
      "SELECT user_id FROM carts WHERE user_id=$1 FOR UPDATE",
      [userId],
    );
  }
  private async readCart(client: Queryable, userId: string): Promise<Cart> {
    const header = await client.query(
      "SELECT revision FROM carts WHERE user_id=$1",
      [userId],
    );
    const rows = await client.query(
      "SELECT p.*,ci.quantity FROM cart_items ci JOIN products p ON p.sku=ci.sku WHERE ci.user_id=$1 ORDER BY p.sku",
      [userId],
    );
    return {
      version: header.rows[0]?.revision ?? 0,
      items: rows.rows.map((row) => ({
        product: serializeProduct(row),
        quantity: row.quantity,
      })),
    };
  }
  async getCart(token?: string) {
    const account = await this.auth.requireRole(token, "customer");
    return this.transaction(async (client) => {
      await this.lockCart(client, account.id);
      return this.readCart(client, account.id);
    });
  }
  private async changeCart(
    token: string | undefined,
    sku: string,
    quantity: number,
    mode: "add" | "set" | "remove",
  ) {
    const account = await this.auth.requireRole(token, "customer");
    return this.transaction(async (client) => {
      await this.lockCart(client, account.id);
      const existing = await client.query(
        "SELECT quantity FROM cart_items WHERE user_id=$1 AND sku=$2",
        [account.id, sku],
      );
      if (mode === "remove") {
        await client.query(
          "DELETE FROM cart_items WHERE user_id=$1 AND sku=$2",
          [account.id, sku],
        );
        if (existing.rowCount)
          await client.query(
            "UPDATE carts SET revision=revision+1 WHERE user_id=$1",
            [account.id],
          );
      } else {
        if (mode === "set" && !existing.rowCount)
          throw new NotFoundException("Sản phẩm không còn trong giỏ hàng.");
        const next =
          mode === "add"
            ? quantity + (existing.rows[0]?.quantity ?? 0)
            : quantity;
        const products = await client.query(
            "SELECT * FROM products WHERE sku=$1 FOR SHARE",
            [sku],
          ),
          product = products.rows[0];
        if (!product || !product.active || product.deleted)
          throw new ConflictException(
            "Sản phẩm đã ngừng bán. Vui lòng chọn sản phẩm khác.",
          );
        if (next > 99 || next > product.stock_quantity)
          throw new ConflictException(
            "Số lượng yêu cầu vượt quá tồn kho hoặc giới hạn 99 máy mỗi sản phẩm.",
          );
        if (!existing.rowCount) {
          const count = await client.query(
            "SELECT count(*)::int AS total FROM cart_items WHERE user_id=$1",
            [account.id],
          );
          if (count.rows[0].total >= 50)
            throw new ConflictException(
              "Giỏ hàng đã đạt giới hạn 50 sản phẩm.",
            );
        }
        await client.query(
          "INSERT INTO cart_items(user_id,sku,quantity) VALUES($1,$2,$3) ON CONFLICT(user_id,sku) DO UPDATE SET quantity=excluded.quantity",
          [account.id, sku, next],
        );
        if (next !== existing.rows[0]?.quantity)
          await client.query(
            "UPDATE carts SET revision=revision+1 WHERE user_id=$1",
            [account.id],
          );
      }
      return this.readCart(client, account.id);
    });
  }
  async addItem(token: string | undefined, raw: unknown) {
    const input = parse(addSchema, raw);
    return this.changeCart(token, input.sku, input.quantity, "add");
  }
  async setQuantity(token: string | undefined, sku: string, raw: unknown) {
    const input = parse(quantitySchema, raw);
    return this.changeCart(token, parse(skuSchema, sku), input.quantity, "set");
  }
  async removeItem(token: string | undefined, sku: string) {
    return this.changeCart(token, parse(skuSchema, sku), 0, "remove");
  }
  private async readOrder(
    client: Queryable,
    id: string,
    userId?: string,
  ): Promise<Order> {
    const result = await client.query(
      "SELECT o.*,p.status AS payment FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.id=$1 AND ($2::uuid IS NULL OR o.user_id=$2)",
      [id, userId ?? null],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException("Không tìm thấy đơn hàng.");
    const items = await client.query(
      "SELECT snapshot,quantity FROM order_items WHERE order_id=$1 ORDER BY sku",
      [id],
    );
    const events = await client.query(
      "SELECT e.from_status,e.to_status,e.actor_id,e.reason,e.created_at,u.name AS actor_name,u.role AS actor_role FROM order_events e JOIN users u ON u.id=e.actor_id WHERE e.order_id=$1 ORDER BY e.id",
      [id],
    );
    return {
      id: row.id,
      createdAt: new Date(row.created_at).toISOString(),
      status: row.status,
      payment: row.payment,
      recipient: row.recipient,
      total: Number(row.total_vnd),
      items: items.rows.map((i) => ({
        product: i.snapshot,
        quantity: i.quantity,
      })),
      events: events.rows.map((e) => ({
        from: e.from_status,
        to: e.to_status,
        actorId: e.actor_id,
        actorName: e.actor_name,
        actorRole: e.actor_role,
        reason: e.reason,
        createdAt: new Date(e.created_at).toISOString(),
      })),
    };
  }
  async checkout(
    token: string | undefined,
    raw: unknown,
  ): Promise<Order & { cart: Cart }> {
    const account = await this.auth.requireRole(token, "customer"),
      input = parse(checkoutSchema, raw);
    input.items.sort((a, b) => a.sku.localeCompare(b.sku));
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    const outcome = await this.transaction<Outcome>(async (client) => {
      await this.lockCart(client, account.id);
      const previous = await client.query(
        "SELECT fingerprint,status_code,response FROM checkout_requests WHERE user_id=$1 AND request_id=$2",
        [account.id, input.requestId],
      );
      if (previous.rowCount) {
        const saved = previous.rows[0];
        if (saved.fingerprint !== fingerprint)
          throw new HttpException(
            {
              message:
                "Mã đặt hàng đã được dùng với nội dung khác. Vui lòng kiểm tra đơn hàng.",
              code: "REQUEST_MISMATCH",
            },
            409,
          );
        return saved.status_code === 201
          ? {
              status: 201,
              body: {
                ...(await this.readOrder(
                  client,
                  saved.response.orderId,
                  account.id,
                )),
                cart: await this.readCart(client, account.id),
              },
            }
          : { status: saved.status_code, body: saved.response };
      }
      const save = async (status: number, body: Record<string, any>) => {
        await client.query(
          "INSERT INTO checkout_requests(user_id,request_id,fingerprint,status_code,response) VALUES($1,$2,$3,$4,$5)",
          [
            account.id,
            input.requestId,
            fingerprint,
            status,
            JSON.stringify(body),
          ],
        );
        return { status, body };
      };
      let cart = await this.readCart(client, account.id);
      const requested = input.items.map(({ sku, quantity }) => ({
        sku,
        quantity,
      }));
      const current = cart.items.map((i) => ({
        sku: i.product.sku,
        quantity: i.quantity,
      }));
      if (
        input.cartVersion !== cart.version ||
        JSON.stringify(requested) !== JSON.stringify(current)
      )
        return save(409, {
          code: "CART_CHANGED",
          message:
            "Giỏ hàng đã thay đổi. Vui lòng kiểm tra lại trước khi đặt hàng.",
          cart,
        });
      const products = await client.query(
        "SELECT * FROM products WHERE sku=ANY($1::text[]) ORDER BY sku FOR UPDATE",
        [input.items.map((i) => i.sku)],
      );
      cart = await this.readCart(client, account.id);
      if (
        products.rows.length !== input.items.length ||
        products.rows.some(
          (p, i) =>
            !p.active ||
            p.deleted ||
            p.stock_quantity < input.items[i].quantity,
        )
      )
        return save(409, {
          code: "STOCK_CHANGED",
          message:
            "Có sản phẩm hết hàng, ngừng bán hoặc không đủ số lượng. Vui lòng kiểm tra lại giỏ hàng.",
          cart,
        });
      if (
        products.rows.some(
          (p, i) => Number(p.price_vnd) !== input.items[i].unitPrice,
        )
      )
        return save(409, {
          code: "PRICE_CHANGED",
          message:
            "Giá sản phẩm đã thay đổi. Tổng tiền đã cập nhật; vui lòng kiểm tra và bấm Đặt hàng lại để xác nhận.",
          cart,
        });
      const total = products.rows.reduce(
        (sum, p, i) =>
          sum + BigInt(p.price_vnd) * BigInt(input.items[i].quantity),
        0n,
      );
      if (total > BigInt(Number.MAX_SAFE_INTEGER))
        return save(409, {
          code: "TOTAL_TOO_LARGE",
          message:
            "Tổng giá trị đơn hàng vượt giới hạn xử lý. Vui lòng giảm số lượng.",
          cart,
        });
      const id = "HL-" + randomBytes(12).toString("hex").toUpperCase();
      await client.query(
        "INSERT INTO orders(id,user_id,recipient,total_vnd,status) VALUES($1,$2,$3,$4,'pending')",
        [id, account.id, JSON.stringify(input.recipient), total.toString()],
      );
      for (let i = 0; i < products.rows.length; i++) {
        const product = products.rows[i],
          quantity = input.items[i].quantity;
        await client.query(
          "INSERT INTO order_items(order_id,sku,quantity,unit_price,snapshot) VALUES($1,$2,$3,$4,$5)",
          [
            id,
            product.sku,
            quantity,
            product.price_vnd,
            JSON.stringify(serializeProduct(product)),
          ],
        );
        await client.query(
          "UPDATE products SET stock_quantity=stock_quantity-$1,record_version=record_version+1 WHERE sku=$2",
          [quantity, product.sku],
        );
        await client.query(
          "INSERT INTO stock_movements(order_id,sku,kind,quantity,actor_id) VALUES($1,$2,'sale',$3,$4)",
          [id, product.sku, quantity, account.id],
        );
      }
      await client.query(
        "INSERT INTO payments(order_id,amount_vnd,status) VALUES($1,$2,'paid')",
        [id, total.toString()],
      );
      await client.query(
        "INSERT INTO order_events(order_id,to_status,actor_id) VALUES($1,'pending',$2)",
        [id, account.id],
      );
      await client.query("DELETE FROM cart_items WHERE user_id=$1", [
        account.id,
      ]);
      await client.query(
        "UPDATE carts SET revision=revision+1 WHERE user_id=$1",
        [account.id],
      );
      await save(201, { orderId: id });
      return {
        status: 201,
        body: {
          ...(await this.readOrder(client, id, account.id)),
          cart: await this.readCart(client, account.id),
        },
      };
    });
    if (outcome.status !== 201)
      throw new HttpException(outcome.body, outcome.status);
    return outcome.body as Order & { cart: Cart };
  }
  async listOrders(token: string | undefined, admin = false) {
    const account = await this.auth.requireRole(
      token,
      admin ? "admin" : "customer",
    );
    return this.transaction(async (client) => {
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const result = await client.query(
        "SELECT id FROM orders WHERE ($1::uuid IS NULL OR user_id=$1) ORDER BY created_at DESC,id DESC",
        [admin ? null : account.id],
      );
      const orders: Order[] = [];
      for (const row of result.rows)
        orders.push(await this.readOrder(client, row.id));
      return orders;
    });
  }
  async listAdminOrders(token: string | undefined, raw: unknown) {
    await this.auth.requireRole(token, "admin");
    const q = parse(adminOrderQuery, raw);
    return this.transaction(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const values: unknown[] = [],
        bind = (v: unknown) => {
          values.push(v);
          return "$" + values.length;
        },
        where = ["true"];
      if (q.search)
        where.push(
          "unaccent(lower(o.id||' '||(o.recipient->>'name'))) LIKE unaccent(lower(" +
            bind("%" + q.search.replace(/[\\%_]/g, "\\$&") + "%") +
            "))",
        );
      if (q.status !== "all") where.push("o.status=" + bind(q.status));
      if (q.payment !== "all") where.push("p.status=" + bind(q.payment));
      if (q.from)
        where.push(
          "o.created_at>=(" +
            bind(q.from) +
            "::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')",
        );
      if (q.to)
        where.push(
          "o.created_at<((" +
            bind(q.to) +
            "::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')",
        );
      const from =
        " FROM orders o JOIN payments p ON p.order_id=o.id WHERE " +
        where.join(" AND ");
      const count = await c.query(
        "SELECT count(*)::int AS total" + from,
        values,
      );
      const rows = await c.query(
        "SELECT o.*,p.status AS payment" +
          from +
          " ORDER BY o.created_at DESC,o.id DESC LIMIT " +
          bind(q.limit) +
          " OFFSET " +
          bind((q.page - 1) * q.limit),
        values,
      );
      return {
        items: rows.rows.map((r) => ({
          id: r.id,
          createdAt: new Date(r.created_at).toISOString(),
          recipient: r.recipient,
          total: Number(r.total_vnd),
          status: r.status,
          payment: r.payment,
        })),
        total: count.rows[0].total,
        page: q.page,
        limit: q.limit,
      };
    });
  }
  async getOrder(token: string | undefined, id: string, admin = false) {
    const account = await this.auth.requireRole(
      token,
      admin ? "admin" : "customer",
    );
    return this.transaction(async (client) => {
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      return this.readOrder(client, id, admin ? undefined : account.id);
    });
  }
  private async transition(
    account: Account,
    id: string,
    status: string,
    reason?: string,
  ) {
    return this.transaction(async (client) => {
      const result = await client.query(
        "SELECT * FROM orders WHERE id=$1 AND ($2::uuid IS NULL OR user_id=$2) FOR UPDATE",
        [id, account.role === "admin" ? null : account.id],
      );
      const order = result.rows[0];
      if (!order) throw new NotFoundException("Không tìm thấy đơn hàng.");
      if (order.status === status) return this.readOrder(client, id);
      const allowed: Record<string, string[]> = {
        pending: ["confirmed", "cancelled"],
        confirmed: ["shipping", "cancelled"],
        shipping: ["completed"],
      };
      if (!allowed[order.status]?.includes(status))
        throw new ConflictException(
          "Đơn hàng đã thay đổi trạng thái và không thể thực hiện thao tác này.",
        );
      if (status === "cancelled") {
        const items = await client.query(
          "SELECT sku,quantity FROM order_items WHERE order_id=$1 ORDER BY sku",
          [id],
        );
        await client.query(
          "SELECT sku FROM products WHERE sku=ANY($1::text[]) ORDER BY sku FOR UPDATE",
          [items.rows.map((i) => i.sku)],
        );
        for (const item of items.rows) {
          await client.query(
            "UPDATE products SET stock_quantity=stock_quantity+$1,record_version=record_version+1 WHERE sku=$2",
            [item.quantity, item.sku],
          );
          await client.query(
            "INSERT INTO stock_movements(order_id,sku,kind,quantity,actor_id) VALUES($1,$2,'restock',$3,$4)",
            [id, item.sku, item.quantity, account.id],
          );
        }
        const refund = await client.query(
          "UPDATE payments SET status='refunded',refunded_at=now() WHERE order_id=$1 AND status='paid'",
          [id],
        );
        if (refund.rowCount !== 1) throw new Error("Inconsistent payment");
      }
      await client.query("UPDATE orders SET status=$1 WHERE id=$2", [
        status,
        id,
      ]);
      await client.query(
        "INSERT INTO order_events(order_id,from_status,to_status,actor_id,reason) VALUES($1,$2,$3,$4,$5)",
        [id, order.status, status, account.id, reason ?? null],
      );
      return this.readOrder(client, id);
    });
  }
  async cancel(token: string | undefined, id: string) {
    return this.transition(
      await this.auth.requireRole(token, "customer"),
      id,
      "cancelled",
    );
  }
  async adminTransition(token: string | undefined, id: string, raw: unknown) {
    const account = await this.auth.requireRole(token, "admin"),
      input = parse(transitionSchema, raw);
    return this.transition(account, id, input.status, input.reason);
  }
}
