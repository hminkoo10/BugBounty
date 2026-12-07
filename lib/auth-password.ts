import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const version = "scrypt-v1";
const saltBytes = 16;
const keyBytes = 64;
const scryptOptions = {
  N: 32768,
  r: 8,
  p: 3,
  maxmem: 64 * 1024 * 1024,
};

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyBytes, scryptOptions, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltBytes);
  const key = await derive(password, salt);
  return [version, salt.toString("base64url"), key.toString("base64url")].join(":");
}

export async function verifyPassword(
  password: string,
  storedHash: string | undefined,
): Promise<boolean> {
  const [format, encodedSalt = "", encodedKey = ""] = storedHash?.split(":") ?? [];
  const salt = Buffer.from(encodedSalt, "base64url");
  const key = Buffer.from(encodedKey, "base64url");
  const validHash = format === version && salt.length === saltBytes && key.length === keyBytes;

  // Unknown accounts still take the same key derivation path.
  const candidate = await derive(password, validHash ? salt : Buffer.alloc(saltBytes));
  return validHash && timingSafeEqual(candidate, key);
}
