// تصغير الصور في المتصفح قبل الرفع.
// ليه: Vercel بيرفض أي طلب أكبر من 4.5 ميجا (413) قبل ما يوصل للكود، وصورة الموبايل لوحدها 3 لـ 12 ميجا.
// فبنصغّر الصورة (أطول ضلع 1800px، JPEG) فتبقى غالبًا 200 لـ 600 كيلوبايت وبنفس وضوح القراءة.

export const SHRINK_MAX_EDGE = 1800;
/** الصورة اللي أصغر من كده بنسيبها زي ما هي */
export const SHRINK_SKIP_BYTES = 700 * 1024;
/** الهدف بعد التصغير (كيلوبايت × 1024) */
export const SHRINK_TARGET_BYTES = 900 * 1024;

/** الأبعاد الجديدة بحيث أطول ضلع مايعدّيش max، من غير تكبير */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!(longest > max)) return { width, height };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/** بترجّع نفس الملف لو مقدرتش تصغّره (مثلًا HEIC) أو مش هيفرق */
export async function shrinkImage(file: File): Promise<File> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return file;
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  if (file.size <= SHRINK_SKIP_BYTES) return file;

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const size = fitWithin(bitmap.width, bitmap.height, SHRINK_MAX_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    // خلفية بيضا عشان الـ PNG الشفاف مايطلعش أسود في JPEG
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();

    let quality = 0.85;
    let blob = await toBlob(canvas, quality);
    while (blob && blob.size > SHRINK_TARGET_BYTES && quality > 0.5) {
      quality = Math.round((quality - 0.1) * 100) / 100;
      blob = await toBlob(canvas, quality);
    }
    if (!blob || blob.size >= file.size) return file;

    const base = file.name.replace(/\.[^./\\]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}
