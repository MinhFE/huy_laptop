import { randomBytes, createHash, randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { PoolClient } from "pg";
import { DatabaseService } from "../database/service";
import { hashPassword, verifyPassword, dummyPasswordHash } from "./password";
import {
  registrationSchema,
  loginSchema,
  profileSchema,
  parse,
} from "./validation";
import { revokeAdvisor } from "../advisor/security";

export type Role = "customer" | "admin";
export type Account = {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  role: Role;
};
const fields = "id,name,email,phone,address,role";
const unauthorized = () =>
  new UnauthorizedException("Vui lòng đăng nhập để tiếp tục.");
function tokenHash(token?: string) {
  return token && /^[A-Za-z0-9_-]{43}$/.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}
  private async transaction<T>(
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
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
  private async issueSession(
    client: PoolClient,
    userId: string,
    oldToken?: string,
    oldAdvisorToken?: string,
  ) {
    await revokeAdvisor(client, oldAdvisorToken);
    const token = randomBytes(32).toString("base64url");
    await client.query(
      "DELETE FROM user_sessions WHERE token_hash=$1 OR expires_at<=now()",
      [tokenHash(oldToken)],
    );
    await client.query(
      "INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",
      [tokenHash(token), userId],
    );
    return token;
  }
  private async create(
    raw: unknown,
    role: Role,
    oldToken?: string,
    oldAdvisorToken?: string,
  ) {
    const input = parse(registrationSchema, raw),
      hash = await hashPassword(input.password);
    try {
      return await this.transaction(async (client) => {
        const result = await client.query<Account>(
          `INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING ${fields}`,
          [randomUUID(), input.name, input.email, hash, role],
        );
        const account = result.rows[0];
        return {
          account,
          token: await this.issueSession(
            client,
            account.id,
            oldToken,
            oldAdvisorToken,
          ),
        };
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505")
        throw new ConflictException(
          "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.",
        );
      throw error;
    }
  }
  register(raw: unknown, oldToken?: string, oldAdvisorToken?: string) {
    return this.create(raw, "customer", oldToken, oldAdvisorToken);
  }
  async createAdmin(raw: unknown) {
    const result = await this.create(raw, "admin");
    await this.logout(result.token);
    return result.account;
  }
  async login(raw: unknown, oldToken?: string, oldAdvisorToken?: string) {
    const input = parse(loginSchema, raw);
    const result = await this.database.pool.query<
      Account & { password_hash: string }
    >(`SELECT ${fields},password_hash FROM users WHERE email=$1`, [
      input.email,
    ]);
    const user = result.rows[0],
      valid = await verifyPassword(
        input.password,
        user?.password_hash ?? dummyPasswordHash,
      );
    if (!user || !valid)
      throw new UnauthorizedException("Email hoặc mật khẩu chưa đúng.");
    const { password_hash, ...account } = user;
    return this.transaction(async (client) => ({
      account,
      token: await this.issueSession(
        client,
        user.id,
        oldToken,
        oldAdvisorToken,
      ),
    }));
  }
  async session(token?: string): Promise<Account | null> {
    const hash = tokenHash(token);
    if (!hash) return null;
    const result = await this.database.pool.query<Account>(
      `SELECT ${fields
        .split(",")
        .map((f) => "u." + f)
        .join(
          ",",
        )} FROM users u JOIN user_sessions s ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now()`,
      [hash],
    );
    return result.rows[0] ?? null;
  }
  async logout(token?: string, oldAdvisorToken?: string) {
    await this.transaction(async (client) => {
      await revokeAdvisor(client, oldAdvisorToken);
      const hash = tokenHash(token);
      if (hash)
        await client.query("DELETE FROM user_sessions WHERE token_hash=$1", [
          hash,
        ]);
    });
  }
  async requireRole(token: string | undefined, role?: Role) {
    const account = await this.session(token);
    if (!account) throw unauthorized();
    if (role && account.role !== role)
      throw new ForbiddenException(
        "Bạn không có quyền thực hiện thao tác này.",
      );
    return account;
  }
  async updateProfile(token: string | undefined, raw: unknown) {
    const input = parse(profileSchema, raw),
      hash = tokenHash(token);
    if (!hash) throw unauthorized();
    const result = await this.database.pool.query<Account>(
      `UPDATE users u SET name=$1,phone=$2,address=$3 FROM user_sessions s WHERE s.user_id=u.id AND s.token_hash=$4 AND s.expires_at>now() RETURNING ${fields
        .split(",")
        .map((f) => "u." + f)
        .join(",")}`,
      [input.name, input.phone, input.address, hash],
    );
    if (!result.rows[0]) throw unauthorized();
    return result.rows[0];
  }
}
