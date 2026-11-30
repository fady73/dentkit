import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// تشفير AES-256-GCM للأسرار اللي بتتخزن في قاعدة البيانات (زي توكن الواتساب).
// المفتاح من WHATSAPP_TOKEN_KEY في السيرفر بس. لو اتغير المفتاح، لازم المعامل تعيد الربط.

function encryptionKey(): Buffer {
  const secret = process.env.WHATSAPP_TOKEN_KEY;
  if (!secret) throw new Error("WHATSAPP_TOKEN_KEY مش موجود في إعدادات السيرفر");
  return createHash("sha256").update(secret).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString("base64")).join(".");
}

export function decryptSecret(payload: string): string {
  const [ivPart, tagPart, dataPart] = payload.split(".");
  if (!ivPart || !tagPart || !dataPart) throw new Error("صيغة السر غلط");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivPart, "base64"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataPart, "base64")), decipher.final()]).toString("utf8");
}
