import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { HttpException } from "@nestjs/common";

const N = 32768,
  r = 8,
  p = 3;
let active = 0;
async function derive(password: string, salt: Buffer): Promise<Buffer> {
  if (active >= 4)
    throw new HttpException("Hệ thống đang bận. Vui lòng thử lại sau.", 429);
  active++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(
        password,
        salt,
        64,
        { N, r, p, maxmem: 64 * 1024 * 1024 },
        (error, key) => (error ? reject(error) : resolve(key)),
      ),
    );
  } finally {
    active--;
  }
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16),
    key = await derive(password, salt);
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${key.toString("base64")}`;
}
export const dummyPasswordHash = `scrypt$${N}$${r}$${p}$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(64).toString("base64")}`;
export async function verifyPassword(password: string, hash: string) {
  const parts = hash.split("$");
  if (
    parts.length !== 6 ||
    parts.slice(0, 4).join("$") !== `scrypt$${N}$${r}$${p}`
  )
    return false;
  const salt = Buffer.from(parts[4], "base64"),
    expected = Buffer.from(parts[5], "base64");
  if (salt.length !== 16 || expected.length !== 64) return false;
  return timingSafeEqual(await derive(password, salt), expected);
}
