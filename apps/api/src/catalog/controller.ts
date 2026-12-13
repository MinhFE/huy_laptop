import {
  Controller,
  Get,
  Param,
  Query,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
  Inject,
} from "@nestjs/common";
import { DatabaseService } from "../database/service";
import { buildCatalogQuery, querySchema } from "./query";
import { serializeProduct as serialize } from "./serialize";
@Controller("api")
export class CatalogController {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}
  private get pool() {
    return this.database.pool;
  }
  @Get("health") async health() {
    try {
      await this.pool.query("SELECT 1 FROM products LIMIT 1");
      return { status: "ok", database: "ready" };
    } catch {
      throw new ServiceUnavailableException("Cơ sở dữ liệu chưa sẵn sàng.");
    }
  }
  @Get("products") async list(@Query() raw: Record<string, unknown>) {
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException("Bộ lọc không hợp lệ.");
    const query = buildCatalogQuery(parsed.data);
    try {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const total = await client.query(query.countSql, query.countValues);
        const rows = await client.query(query.sql, query.values);
        await client.query("COMMIT");
        return {
          items: rows.rows.map(serialize),
          total: total.rows[0].total,
          page: parsed.data.page,
          limit: parsed.data.limit,
        };
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    } catch {
      throw new ServiceUnavailableException(
        "Chưa tải được danh mục. Vui lòng thử lại.",
      );
    }
  }
  @Get("products/:sku") async detail(@Param("sku") sku: string) {
    if (!/^[A-Z0-9]{1,40}$/.test(sku))
      throw new NotFoundException("Sản phẩm không còn bán.");
    let rows;
    try {
      rows = await this.pool.query(
        "SELECT * FROM products WHERE sku=$1 AND active=true AND deleted=false",
        [sku],
      );
    } catch {
      throw new ServiceUnavailableException("Chưa tải được sản phẩm.");
    }
    if (!rows.rowCount) throw new NotFoundException("Sản phẩm không còn bán.");
    return serialize(rows.rows[0]);
  }
}
