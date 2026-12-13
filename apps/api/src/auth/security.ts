import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
} from "@nestjs/common";

export type AuthRequest = {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
  body?: unknown;
};
export const SESSION_COOKIE = "huy_session";
export function sessionToken(request: AuthRequest) {
  const raw = request.headers.cookie;
  if (typeof raw !== "string") return undefined;
  const matches = raw
    .split(";")
    .map((v) => v.trim())
    .filter((v) => v.startsWith(SESSION_COOKIE + "="));
  return matches.length === 1
    ? matches[0].slice(SESSION_COOKIE.length + 1)
    : undefined;
}
export function sessionCookie(token: string, clear = false) {
  return `${SESSION_COOKIE}=${clear ? "" : token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : 604800}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
export class AuthSecurity {
  private readonly attempts = new Map<
    string,
    { count: number; expires: number }
  >();
  private readonly origins = new Set(
    (process.env.APP_ORIGINS ?? "http://127.0.0.1:5173,http://localhost:5173")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean),
  );
  constructor(private readonly now: () => number = Date.now) {}
  checkWrite(request: AuthRequest) {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
    if (
      typeof request.headers.origin !== "string" ||
      !this.origins.has(request.headers.origin) ||
      request.headers["x-requested-with"] !== "HuyLaptop" ||
      !/^application\/json(?:\s*;|$)/i.test(
        String(request.headers["content-type"] ?? ""),
      )
    )
      throw new ForbiddenException(
        "Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại.",
      );
  }
  throttle(request: AuthRequest) {
    const now = this.now();
    for (const [key, value] of this.attempts)
      if (value.expires <= now) this.attempts.delete(key);
    const ip = request.socket.remoteAddress ?? "unknown";
    const raw = (request.body as { email?: unknown } | undefined)?.email;
    const email =
      typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 254) : "";
    const keys: [string, number][] = [
      ["ip:" + ip, 30],
      ["email:" + ip + ":" + email, 10],
    ];
    if (
      keys.some(
        ([key, limit]) => (this.attempts.get(key)?.count ?? 0) >= limit,
      ) ||
      this.attempts.size >= 10000
    )
      throw new HttpException(
        "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.",
        429,
      );
    for (const [key] of keys) {
      const record = this.attempts.get(key) ?? {
        count: 0,
        expires: now + 15 * 60 * 1000,
      };
      record.count++;
      this.attempts.set(key, record);
    }
  }
}
@Injectable()
export class AuthWriteGuard implements CanActivate {
  constructor(@Inject(AuthSecurity) private readonly security: AuthSecurity) {}
  canActivate(context: ExecutionContext) {
    this.security.checkWrite(context.switchToHttp().getRequest<AuthRequest>());
    return true;
  }
}
