// مرفقات طلبات الدكاترة من صفحة المعمل: صور (بتتصغّر في المتصفح) وملف سكان واحد (PDF أو STL).
// الرفع بيروح مباشرة لـ Supabase Storage بـ signed URL، فحد Vercel (4.5 ميجا) مش بيأثر.

export const REQUEST_BUCKET = "order-request-files";
export const REQUEST_MAX_FILES = 6;
export const REQUEST_MAX_BYTES = 20 * 1024 * 1024;
export const REQUEST_MAX_PHOTOS = 5;

const ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "pdf", "stl"] as const;

// الـ mime اللي بيتخزن. بنحدده من الامتداد مش من اللي المتصفح بيبعته.
const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  stl: "application/octet-stream",
};

export const SCAN_FILE_ACCEPT = ".pdf,.stl,application/pdf";

export function fileExtension(name: string): string | null {
  const match = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return match ? match[1].toLowerCase() : null;
}

export function requestMimeFor(extension: string): string {
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
}

export function isImageName(name: string): boolean {
  const extension = fileExtension(name);
  return extension === "jpg" || extension === "jpeg" || extension === "png" || extension === "webp";
}

export type RequestFileMeta = { name: string; size: number };

export function requestFileError(file: RequestFileMeta): string | null {
  const extension = fileExtension(file.name);
  if (!extension || !(ALLOWED_EXTENSIONS as readonly string[]).includes(extension)) {
    return `«${file.name}» نوعه مش مسموح. المسموح: صور وPDF وSTL.`;
  }
  if (!Number.isFinite(file.size) || file.size <= 0) return `«${file.name}» فاضي.`;
  if (file.size > REQUEST_MAX_BYTES) return `«${file.name}» أكبر من 20 ميجا.`;
  return null;
}

export function requestFilesError(files: readonly RequestFileMeta[]): string | null {
  if (files.length > REQUEST_MAX_FILES) return `أقصى حاجة ${REQUEST_MAX_FILES} ملفات.`;
  for (const file of files) {
    const problem = requestFileError(file);
    if (problem) return problem;
  }
  return null;
}
