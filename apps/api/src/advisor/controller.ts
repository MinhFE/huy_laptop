import {
  Body,
  Controller,
  Get,
  HttpException,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import {
  AuthWriteGuard,
  sessionToken,
  type AuthRequest,
} from "../auth/security";
import { parse } from "../auth/validation";
import { AdvisorService } from "./service";
import { advisorCookie, advisorToken } from "./security";
const startSchema = z.object({ reset: z.boolean().default(false) }).strict();
type Response = { setHeader: (name: string, value: string) => void };
@Controller("api/advisor")
@UseGuards(AuthWriteGuard)
export class AdvisorController {
  private readonly limits = new Map<
    string,
    { count: number; expires: number }
  >();
  constructor(
    @Inject(AdvisorService) private readonly advisor: AdvisorService,
  ) {}
  private identity(request: AuthRequest) {
    return {
      advisorToken: advisorToken(request),
      authToken: sessionToken(request),
    };
  }
  private throttle(request: AuthRequest) {
    const now = Date.now();
    for (const [key, value] of this.limits)
      if (value.expires <= now) this.limits.delete(key);
    const key = request.socket.remoteAddress ?? "unknown",
      previous = this.limits.get(key);
    if (
      (previous?.count ?? 0) >= 30 ||
      (!previous && this.limits.size >= 10000)
    )
      throw new HttpException(
        "Bạn thao tác quá nhanh. Vui lòng thử lại sau một phút.",
        429,
      );
    this.limits.set(key, {
      count: (previous?.count ?? 0) + 1,
      expires: previous?.expires ?? now + 60000,
    });
  }
  @Get("session") async get(@Req() request: AuthRequest) {
    return { session: await this.advisor.get(this.identity(request)) };
  }
  @Post("session") async start(
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.throttle(request);
    const input = parse(startSchema, body),
      started = await this.advisor.start(this.identity(request), input.reset);
    response.setHeader("Set-Cookie", advisorCookie(started.token));
    return { session: started.state };
  }
  @Post("needs") async confirm(
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    this.throttle(request);
    return {
      session: await this.advisor.confirm(this.identity(request), body),
    };
  }
  @Post("messages") async send(
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    this.throttle(request);
    return { session: await this.advisor.send(this.identity(request), body) };
  }
}
