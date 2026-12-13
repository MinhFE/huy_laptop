import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthRequest, AuthWriteGuard, sessionToken } from "../auth/security";
import { CommerceService } from "./service";
@Controller("api/cart")
@UseGuards(AuthWriteGuard)
export class CartController {
  constructor(
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}
  @Get() get(@Req() request: AuthRequest) {
    return this.commerce.getCart(sessionToken(request));
  }
  @Post("items") @HttpCode(200) add(
    @Req() request: AuthRequest,
    @Body() body: unknown,
  ) {
    return this.commerce.addItem(sessionToken(request), body);
  }
  @Patch("items/:sku") update(
    @Req() request: AuthRequest,
    @Param("sku") sku: string,
    @Body() body: unknown,
  ) {
    return this.commerce.setQuantity(sessionToken(request), sku, body);
  }
  @Delete("items/:sku") remove(
    @Req() request: AuthRequest,
    @Param("sku") sku: string,
  ) {
    return this.commerce.removeItem(sessionToken(request), sku);
  }
}
@Controller("api/orders")
@UseGuards(AuthWriteGuard)
export class OrdersController {
  constructor(
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}
  @Get() list(@Req() request: AuthRequest) {
    return this.commerce.listOrders(sessionToken(request));
  }
  @Post() checkout(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.commerce.checkout(sessionToken(request), body);
  }
  @Get(":id") get(@Req() request: AuthRequest, @Param("id") id: string) {
    return this.commerce.getOrder(sessionToken(request), id);
  }
  @Post(":id/cancel") @HttpCode(200) cancel(
    @Req() request: AuthRequest,
    @Param("id") id: string,
  ) {
    return this.commerce.cancel(sessionToken(request), id);
  }
}
@Controller("api/admin/orders")
@UseGuards(AuthWriteGuard)
export class AdminOrdersController {
  constructor(
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}
  @Get() list(@Req() request: AuthRequest, @Query() query: unknown) {
    return this.commerce.listAdminOrders(sessionToken(request), query);
  }
  @Get(":id") get(@Req() request: AuthRequest, @Param("id") id: string) {
    return this.commerce.getOrder(sessionToken(request), id, true);
  }
  @Patch(":id/status") transition(
    @Req() request: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.commerce.adminTransition(sessionToken(request), id, body);
  }
}
