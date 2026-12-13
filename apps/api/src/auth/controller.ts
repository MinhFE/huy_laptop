import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { AuthService } from "./service";
import {
  AuthRequest,
  AuthSecurity,
  AuthWriteGuard,
  sessionCookie,
  sessionToken,
} from "./security";
import { advisorCookie, advisorToken } from "../advisor/security";
type Response = { setHeader: (name: string, value: string | string[]) => void };

@Controller("api/auth")
@UseGuards(AuthWriteGuard)
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuthSecurity) private readonly security: AuthSecurity,
  ) {}
  @Get("session") async session(@Req() request: AuthRequest) {
    return { account: await this.auth.session(sessionToken(request)) };
  }
  @Post("register") async register(
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.security.throttle(request);
    const { account, token } = await this.auth.register(
      body,
      sessionToken(request),
      advisorToken(request),
    );
    response.setHeader("Set-Cookie", [
      sessionCookie(token),
      advisorCookie("", true),
    ]);
    return { account };
  }
  @Post("login") @HttpCode(200) async login(
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.security.throttle(request);
    const { account, token } = await this.auth.login(
      body,
      sessionToken(request),
      advisorToken(request),
    );
    response.setHeader("Set-Cookie", [
      sessionCookie(token),
      advisorCookie("", true),
    ]);
    return { account };
  }
  @Post("logout") @HttpCode(200) async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(sessionToken(request), advisorToken(request));
    response.setHeader("Set-Cookie", [
      sessionCookie("", true),
      advisorCookie("", true),
    ]);
    return { ok: true };
  }
}
@Controller("api/account")
@UseGuards(AuthWriteGuard)
export class AccountController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @Patch("profile") async profile(
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    return {
      account: await this.auth.updateProfile(sessionToken(request), body),
    };
  }
}
@Controller("api/admin")
@UseGuards(AuthWriteGuard)
export class AdminSessionController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @Get("session") async session(@Req() request: AuthRequest) {
    return {
      account: await this.auth.requireRole(sessionToken(request), "admin"),
    };
  }
}
