import "reflect-metadata";
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Module,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { CatalogController } from "./catalog/controller";
import { DatabaseService } from "./database/service";
import { AuthService } from "./auth/service";
import { AuthSecurity, AuthWriteGuard } from "./auth/security";
import {
  AccountController,
  AuthController,
  AdminSessionController,
} from "./auth/controller";
import {
  CartController,
  OrdersController,
  AdminOrdersController,
} from "./commerce/controller";
import { CommerceService } from "./commerce/service";
import { AdminProducts } from "./admin/products";
import {
  AdminProductsController,
  AdminMediaController,
  MediaController,
} from "./admin/controller";
import { AdminMedia } from "./admin/media";
import { AdvisorController } from "./advisor/controller";
import { AdvisorService } from "./advisor/service";

@Catch()
class SafeErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : (error as { status?: number })?.status === 413
          ? 413
          : 500;
    const message =
      error instanceof HttpException
        ? error.message
        : status === 413
          ? "Thông tin gửi lên quá dài."
          : "Chưa thực hiện được thao tác. Vui lòng thử lại.";
    const details = error instanceof HttpException ? error.getResponse() : null;
    const business =
      details && typeof details === "object"
        ? (details as { code?: string; cart?: unknown })
        : {};
    response.status(status).json({
      statusCode: status,
      message,
      ...(typeof business.code === "string" ? { code: business.code } : {}),
      ...(business.cart ? { cart: business.cart } : {}),
    });
  }
}
export async function createApplication(database?: DatabaseService) {
  @Module({
    controllers: [
      CatalogController,
      AuthController,
      AccountController,
      AdminSessionController,
      CartController,
      OrdersController,
      AdminOrdersController,
      AdminProductsController,
      AdminMediaController,
      MediaController,
      AdvisorController,
    ],
    providers: [
      database
        ? { provide: DatabaseService, useValue: database }
        : DatabaseService,
      AuthService,
      CommerceService,
      AdminProducts,
      AdminMedia,
      AdvisorService,
      { provide: AuthSecurity, useFactory: () => new AuthSecurity() },
      AuthWriteGuard,
    ],
  })
  class AppModule {}
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ["error", "warn"],
    bodyParser: false,
  });
  app.use((request: any, response: any, next: () => void) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (
      /^\/api\/(auth|account|admin|cart|orders|advisor)(\/|$)/.test(
        request.path,
      )
    )
      response.setHeader("Cache-Control", "no-store");
    next();
  });
  app.useBodyParser("json", {
    limit: "8mb",
    type: (r: any) =>
      r.path === "/api/admin/media" &&
      /^application\/json(?:\s*;|$)/i.test(r.headers["content-type"] ?? ""),
  });
  app.useBodyParser("json", {
    limit: "64kb",
    type: (r: any) =>
      /^\/api\/admin\/products(?:\/|$)/.test(r.path) &&
      /^application\/json(?:\s*;|$)/i.test(r.headers["content-type"] ?? ""),
  });
  app.useBodyParser("json", { limit: "16kb" });
  app.useGlobalFilters(new SafeErrors());
  return app;
}
