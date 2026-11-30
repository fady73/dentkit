"use client";

import { useEffect, useRef, useState } from "react";
import { CloudUpload, ImagePlus, X } from "lucide-react";
import clsx from "clsx";
import { shrinkImage } from "@/lib/image-shrink";

type Props = {
  name: string;
  title: string;
  hint: string;
  accept?: string;
  multiple?: boolean;
  required?: boolean;
  maxFiles?: number;
  maxMb?: number;
  /** إجمالي حجم كل الصور في الطلب الواحد. Vercel بيرفض أي طلب فوق 4.5 ميجا، فالافتراضي 4 */
  maxTotalMb?: number;
  error?: string;
};

type Picked = { file: File; url: string };

// منطقة رفع صور: زرار كبير بحدود منقّطة، معاينة مصغّرة لكل صورة، وإمكانية حذف صورة قبل الإرسال.
// الملفات المختارة بتتحط في الـ input نفسه (DataTransfer) فالـ form بيبعتها عادي، وبتتفضّى لما الـ form يتعمله reset.
export function FileDrop({
  name,
  title,
  hint,
  accept = "image/*",
  multiple = false,
  required = false,
  maxFiles = 5,
  maxMb = 5,
  maxTotalMb = 4,
  error,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const pickedRef = useRef<Picked[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  function sync(next: Picked[]) {
    const transfer = new DataTransfer();
    for (const item of next) transfer.items.add(item.file);
    if (inputRef.current) inputRef.current.files = transfer.files;
    pickedRef.current = next;
    setPicked((current) => {
      for (const item of current) if (!next.includes(item)) URL.revokeObjectURL(item.url);
      return next;
    });
  }

  async function add(list: FileList | File[]) {
    setLocalError(null);
    const incoming = Array.from(list);
    const notImage = incoming.find((file) => !file.type.startsWith("image/"));
    if (notImage) {
      setLocalError("اختار صورة (JPG أو PNG أو WebP).");
      return;
    }
    // الصورة بتتصغّر هنا قبل الرفع (Vercel بيرفض أي طلب فوق 4.5 ميجا)
    setBusy(true);
    const shrunk: File[] = [];
    for (const file of incoming.slice(0, multiple ? maxFiles : 1)) shrunk.push(await shrinkImage(file));
    setBusy(false);

    const tooBig = shrunk.find((file) => file.size > maxMb * 1024 * 1024);
    if (tooBig) {
      setLocalError(`الصورة «${tooBig.name}» أكبر من ${maxMb} ميجا حتى بعد التصغير. جرّب صورة تانية.`);
      return;
    }
    const current = pickedRef.current;
    const fresh = shrunk.map((file) => ({ file, url: URL.createObjectURL(file) }));
    const merged = multiple ? [...current, ...fresh] : fresh;
    const discard = () => {
      for (const item of fresh) URL.revokeObjectURL(item.url);
    };
    if (merged.length > maxFiles) {
      discard();
      setLocalError(`أقصى حاجة ${maxFiles} صور.`);
      return;
    }
    const total = merged.reduce((sum, item) => sum + item.file.size, 0);
    if (total > maxTotalMb * 1024 * 1024) {
      discard();
      setLocalError(`حجم الصور كلها كبير (الحد ${maxTotalMb} ميجا). شيل صورة أو اختار صور أصغر.`);
      return;
    }
    if (!multiple) for (const item of current) URL.revokeObjectURL(item.url);
    sync(merged);
  }

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      pickedRef.current = [];
      setPicked((current) => {
        for (const item of current) URL.revokeObjectURL(item.url);
        return [];
      });
      setLocalError(null);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  const shownError = localError ?? error ?? null;
  const hasFiles = picked.length > 0;

  return (
    <div>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.files.length) add(event.dataTransfer.files);
        }}
        className={clsx(
          "flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed p-4 transition-colors",
          dragging ? "border-brand bg-h-e6f4f3" : "border-brand/40 bg-h-eef6f5 hover:border-brand",
          shownError && "border-danger/60",
        )}
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
          {hasFiles && multiple ? <ImagePlus size={22} /> : <CloudUpload size={22} />}
        </span>
        <span className="min-w-0">
          <span className="block font-semibold">
            {busy ? "جاري تجهيز الصورة…" : hasFiles ? (multiple ? "ضيف صورة كمان" : "غيّر الصورة") : title}
          </span>
          <span className="mt-0.5 block text-[13px] leading-5 text-muted">{hint}</span>
        </span>
        <input
          ref={inputRef}
          type="file"
          name={name}
          accept={accept}
          multiple={multiple}
          required={required && !hasFiles}
          className="sr-only"
          onChange={(event) => {
            if (event.target.files?.length) add(event.target.files);
            else if (!hasFiles) sync([]);
          }}
        />
      </label>

      {hasFiles ? (
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {picked.map((item) => (
            <li key={item.url} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-page">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.url} alt={item.file.name} className="size-full object-cover" />
              <button
                type="button"
                aria-label={`شيل ${item.file.name}`}
                onClick={() => sync(picked.filter((other) => other !== item))}
                className="absolute end-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {shownError ? (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {shownError}
        </p>
      ) : null}
    </div>
  );
}
