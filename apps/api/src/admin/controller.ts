import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { AuthRequest, AuthWriteGuard, sessionToken } from "../auth/security";
import { AdminProducts } from "./products";
import { AdminMedia } from "./media";
@Controller("api/admin/products")
@UseGuards(AuthWriteGuard)
export class AdminProductsController {
  constructor(
    @Inject(AdminProducts) private readonly products: AdminProducts,
  ) {}
  @Get() list(@Req() r: AuthRequest, @Query() query: unknown) {
    return this.products.list(sessionToken(r), query);
  }
  @Post() create(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.products.create(sessionToken(r), body);
  }
  @Get(":sku") get(@Req() r: AuthRequest, @Param("sku") sku: string) {
    return this.products.get(sessionToken(r), sku);
  }
  @Patch(":sku") update(
    @Req() r: AuthRequest,
    @Param("sku") sku: string,
    @Body() body: unknown,
  ) {
    return this.products.update(sessionToken(r), sku, body);
  }
  @Patch(":sku/status") status(
    @Req() r: AuthRequest,
    @Param("sku") sku: string,
    @Body() body: unknown,
  ) {
    return this.products.status(sessionToken(r), sku, body);
  }
  @Post(":sku/source-review") verifySource(
    @Req() r: AuthRequest,
    @Param("sku") sku: string,
    @Body() body: unknown,
  ) {
    return this.products.verifySource(sessionToken(r), sku, body);
  }
  @Post(":sku/source-review/reopen") reopenSource(
    @Req() r: AuthRequest,
    @Param("sku") sku: string,
    @Body() body: unknown,
  ) {
    return this.products.reopenSource(sessionToken(r), sku, body);
  }
  @Delete(":sku") remove(
    @Req() r: AuthRequest,
    @Param("sku") sku: string,
    @Body() body: unknown,
  ) {
    return this.products.remove(sessionToken(r), sku, body);
  }
}
@Controller("api/admin/media")
@UseGuards(AuthWriteGuard)
export class AdminMediaController {
  constructor(@Inject(AdminMedia) private readonly media: AdminMedia) {}
  @Post() upload(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.media.upload(sessionToken(r), body);
  }
}
@Controller("api/media")
export class MediaController {
  constructor(@Inject(AdminMedia) private readonly media: AdminMedia) {}
  @Get(":id") async image(
    @Req() r: AuthRequest,
    @Param("id") id: string,
    @Res() response: any,
  ) {
    const result = await this.media.read(sessionToken(r), id);
    response.setHeader("Content-Type", "image/webp");
    response.setHeader(
      "Cache-Control",
      result.published ? "public, max-age=31536000, immutable" : "no-store",
    );
    response.setHeader("Content-Length", result.bytes.length);
    response.end(result.bytes);
  }
}
