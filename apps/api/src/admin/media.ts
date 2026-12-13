import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import sharp from "sharp";
import { z } from "zod";
import { DatabaseService } from "../database/service";
import { AuthService } from "../auth/service";
import { parse } from "../auth/validation";
const inputSchema = z
  .object({
    filename: z.string().trim().min(1).max(180),
    base64: z.string().min(1),
  })
  .strict();
const maxBytes = 5 * 1024 * 1024;
@Injectable()
export class AdminMedia {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  async upload(token: string | undefined, raw: unknown) {
    const user = await this.auth.requireRole(token, "admin"),
      input = parse(inputSchema, raw);
    if (input.base64.length > Math.ceil(maxBytes / 3) * 4)
      throw new HttpException("Mỗi ảnh tối đa 5 MB.", 413);
    if (input.base64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(input.base64))
      throw new BadRequestException("Dữ liệu ảnh không hợp lệ.");
    const source = Buffer.from(input.base64, "base64");
    if (source.length > maxBytes)
      throw new HttpException("Mỗi ảnh tối đa 5 MB.", 413);
    if (source.toString("base64") !== input.base64)
      throw new BadRequestException("Dữ liệu ảnh không hợp lệ.");
    let bytes: Buffer;
    try {
      const image = sharp(source, {
          limitInputPixels: 40000000,
          failOn: "warning",
        }),
        metadata = await image.metadata();
      if (
        !["jpeg", "png", "webp"].includes(metadata.format ?? "") ||
        (metadata.pages ?? 1) > 1
      )
        throw new Error("Unsupported format");
      bytes = await image
        .rotate()
        .resize({
          width: 1600,
          height: 1600,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 85 })
        .toBuffer();
      if (bytes.length > maxBytes) throw new Error("Too large");
    } catch {
      throw new BadRequestException(
        "Ảnh chưa hợp lệ. Chọn JPEG, PNG hoặc WebP một khung hình, tối đa 40 triệu điểm ảnh.",
      );
    }
    const c = await this.database.pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(11704,hashtext($1))", [
        user.id,
      ]);
      await c.query(
        "DELETE FROM product_media WHERE product_sku IS NULL AND created_at<now()-interval '24 hours'",
      );
      const pending = await c.query(
        "SELECT count(*)::int AS total FROM product_media WHERE owner_id=$1 AND product_sku IS NULL",
        [user.id],
      );
      if (pending.rows[0].total >= 50)
        throw new HttpException(
          "Có quá nhiều ảnh chưa được lưu vào sản phẩm. Vui lòng lưu sản phẩm trước khi tải thêm.",
          429,
        );
      const id = randomUUID();
      await c.query(
        "INSERT INTO product_media(id,owner_id,filename,bytes) VALUES($1,$2,$3,$4)",
        [id, user.id, input.filename, bytes],
      );
      await c.query("COMMIT");
      return { id, url: "/api/media/" + id, filename: input.filename };
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  async read(token: string | undefined, id: string) {
    if (!z.uuid().safeParse(id).success)
      throw new NotFoundException("Không tìm thấy ảnh.");
    const result = await this.database.pool.query(
        "SELECT owner_id,product_sku,bytes FROM product_media WHERE id=$1",
        [id],
      ),
      row = result.rows[0];
    if (!row) throw new NotFoundException("Không tìm thấy ảnh.");
    if (!row.product_sku) {
      const account = await this.auth.session(token);
      if (account?.role !== "admin" || account.id !== row.owner_id)
        throw new NotFoundException("Không tìm thấy ảnh.");
    }
    return { bytes: Buffer.from(row.bytes), published: !!row.product_sku };
  }
}
