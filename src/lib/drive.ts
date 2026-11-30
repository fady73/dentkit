import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

const DRIVE_PREFIX = "gdrive:";
const SCOPE = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email";

export function googleDriveConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.WHATSAPP_TOKEN_KEY);
}

export function drivePath(fileId: string): string {
  return `${DRIVE_PREFIX}${fileId}`;
}

export function driveFileId(path: string): string | null {
  return path.startsWith(DRIVE_PREFIX) ? path.slice(DRIVE_PREFIX.length) : null;
}

export function driveRedirectUri(origin: string): string {
  return `${origin.replace(/\/$/, "")}/api/google/drive/callback`;
}

// في الإنتاج عنوان الرجوع ثابت على dentkit.app، عشان يطابق اللي متسجل في جوجل.
export function driveOAuthOrigin(request: Request): string {
  if (process.env.VERCEL_ENV === "production") return "https://dentkit.app";
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = (forwardedHost ?? request.headers.get("host") ?? "").split(",")[0].trim();
  if (!host) return "http://localhost:3000";
  const proto = (request.headers.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  return `${proto}://${host}`;
}

export function signDriveState(labId: string): string {
  const secret = process.env.WHATSAPP_TOKEN_KEY;
  if (!secret) throw new Error("WHATSAPP_TOKEN_KEY مش موجود في إعدادات السيرفر");
  const payload = Buffer.from(JSON.stringify({ labId, exp: Date.now() + 15 * 60 * 1000 })).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readDriveState(state: string): string | null {
  const secret = process.env.WHATSAPP_TOKEN_KEY;
  if (!secret) return null;
  const dot = state.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = state.slice(0, dot);
  const sig = state.slice(dot + 1);
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { labId?: string; exp?: number };
    if (!body.labId || !body.exp || body.exp < Date.now()) return null;
    return body.labId;
  } catch {
    return null;
  }
}

export function driveAuthUrl(origin: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: driveRedirectUri(origin),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

type DriveRow = { email: string | null; folder_id: string; refresh_token: string };

/**
 * المعمل يقدر يرفع ملفات الطلبات؟ لو مفاتيح جوجل مش متظبطة على السيرفر الرفع بيروح Supabase (متاح دايمًا)،
 * غير كده لازم درايف المعمل يكون مربوط.
 */
export async function canUploadOrderFiles(labId: string): Promise<boolean> {
  if (!googleDriveConfigured()) return true;
  const row = await readRow(labId);
  return Boolean(row?.refresh_token && row.folder_id);
}

export async function driveAccountEmail(labId: string): Promise<string | null> {
  const row = await readRow(labId);
  return row?.email ?? null;
}

async function readRow(labId: string): Promise<DriveRow | null> {
  if (!hasAdminKey()) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("lab_drive")
    .select("email, folder_id, refresh_token")
    .eq("lab_id", labId)
    .maybeSingle();
  if (error || !data) return null;
  return data as DriveRow;
}

async function accessTokenFromRefresh(refreshToken: string): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const json = (await response.json()) as { access_token?: string };
  if (!response.ok || !json.access_token) throw new Error("drive token");
  return json.access_token;
}

export async function labAccessToken(labId: string): Promise<{ token: string; folderId: string } | null> {
  const row = await readRow(labId);
  if (!row) return null;
  try {
    const refreshToken = decryptSecret(row.refresh_token);
    const token = await accessTokenFromRefresh(refreshToken);
    return { token, folderId: row.folder_id };
  } catch {
    return null;
  }
}

export class DriveQuotaError extends Error {
  constructor() {
    super("drive_quota");
  }
}

function driveIsFull(body: string): boolean {
  return /storageQuotaExceeded|storage quota has been exceeded/i.test(body);
}

async function rejectDrive(response: Response, fallback: string): Promise<never> {
  const body = await response.text();
  if (response.status === 403 && driveIsFull(body)) throw new DriveQuotaError();
  throw new Error(fallback);
}

export async function uploadDriveFile(token: string, folderId: string, file: File): Promise<string> {
  const start = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": file.type || "application/octet-stream",
      "X-Upload-Content-Length": String(file.size),
    },
    body: JSON.stringify({ name: file.name.slice(0, 200) || "file", parents: [folderId] }),
  });
  const location = start.headers.get("location");
  if (!start.ok || !location) {
    await rejectDrive(start, "drive start");
    throw new Error("drive start");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const put = await fetch(location, {
    method: "PUT",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
    },
    body: bytes,
  });
  if (!put.ok) await rejectDrive(put, "drive put");
  const json = (await put.json()) as { id?: string };
  if (!json.id) throw new Error("drive put");
  return json.id;
}

export async function deleteDriveFile(labId: string, fileId: string): Promise<void> {
  const access = await labAccessToken(labId);
  if (!access) return;
  await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${access.token}` },
  });
}

export async function downloadDriveFile(labId: string, fileId: string): Promise<Response | null> {
  const access = await labAccessToken(labId);
  if (!access) return null;
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${access.token}` },
  });
  if (!response.ok) return null;
  return response;
}

export async function exchangeDriveCode(origin: string, code: string): Promise<{ refreshToken: string; email: string | null; folderId: string }> {
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: driveRedirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const tokenJson = (await tokenResponse.json()) as { access_token?: string; refresh_token?: string };
  if (!tokenResponse.ok || !tokenJson.access_token || !tokenJson.refresh_token) throw new Error("token");

  const profile = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profileJson = (await profile.json()) as { email?: string };

  const folderId = await ensureFolder(tokenJson.access_token);
  return { refreshToken: tokenJson.refresh_token, email: profileJson.email ?? null, folderId };
}

async function ensureFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent("name = 'DentKit' and mimeType = 'application/vnd.google-apps.folder' and trashed = false");
  const existing = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id)&pageSize=1`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const existingJson = (await existing.json()) as { files?: { id: string }[] };
  if (existingJson.files?.[0]?.id) return existingJson.files[0].id;

  const created = await fetch("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "DentKit", mimeType: "application/vnd.google-apps.folder" }),
  });
  const createdJson = (await created.json()) as { id?: string };
  if (!created.ok || !createdJson.id) throw new Error("folder");
  return createdJson.id;
}

export async function saveDriveConnection(labId: string, input: { email: string | null; folderId: string; refreshToken: string }) {
  if (!hasAdminKey()) throw new Error("admin");
  const admin = createAdminClient();
  const { error } = await admin.from("lab_drive").upsert({
    lab_id: labId,
    email: input.email,
    folder_id: input.folderId,
    refresh_token: encryptSecret(input.refreshToken),
    connected_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}
