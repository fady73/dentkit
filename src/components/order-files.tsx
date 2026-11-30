"use client";

import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { CloudUpload, Download, FileBox, FileText, X } from "lucide-react";
import { addFiles, deleteFile } from "@/app/(app)/orders/actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { buttonClass } from "@/components/ui";
import { NOUNS, formatCount } from "@/lib/domain/arabic";

export type OrderFileItem = {
  id: string;
  name: string;
  url: string | null;
  size_bytes: number | null;
};

function kindOf(name: string): "image" | "pdf" | "file" {
  if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(name)) return "image";
  if (/\.pdf$/i.test(name)) return "pdf";
  return "file";
}

function formatSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function OrderFiles({ files, orderId }: { files: OrderFileItem[]; orderId: string }) {
  const [open, setOpen] = useState<OrderFileItem | null>(null);
  const openKind = open ? kindOf(open.name) : null;

  return (
    <>
      <ul className="flex flex-col gap-3">
        {files.map((file) => {
          const kind = kindOf(file.name);
          const canView = Boolean(file.url) && (kind === "image" || kind === "pdf");
          return (
            <li key={file.id} className="flex items-center justify-between gap-3 rounded-lg bg-h-f1f3ff p-3.5">
              <button
                type="button"
                disabled={!file.url}
                onClick={() => {
                  if (!file.url) return;
                  if (canView) setOpen(file);
                  else window.open(file.url, "_blank", "noopener");
                }}
                className="flex min-w-0 flex-1 items-center gap-3 text-start disabled:cursor-default"
              >
                {kind === "image" && file.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={file.url} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-h-c3e7e4 text-brand">
                    {kind === "pdf" ? <FileText size={22} /> : <FileBox size={22} />}
                  </span>
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium" dir="ltr">
                    {file.name}
                  </span>
                  <span className="text-[13px] text-h-98a2b3">
                    {file.size_bytes ? formatSize(file.size_bytes) : ""}
                    {file.size_bytes ? " · " : ""}
                    {canView ? "اضغط للعرض" : file.url ? "اضغط للتحميل" : ""}
                  </span>
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-2">
                {file.url ? (
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-h-ffffff px-3.5 text-sm font-medium shadow-sm transition-colors hover:bg-brand hover:text-white"
                  >
                    <Download size={18} />
                    فتح
                  </a>
                ) : null}
                <ConfirmDelete
                  action={deleteFile}
                  fields={{ file_id: file.id, order_id: orderId }}
                  ariaLabel={`حذف ${file.name}`}
                  title="حذف الملف؟"
                  description={`«${file.name}» هيتمسح من الطلب، ومش هتقدر ترجّعه.`}
                  confirmLabel="نعم، احذف الملف"
                />
              </div>
            </li>
          );
        })}
      </ul>

      {open && open.url && openKind !== "file" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(null)}>
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-h-ffffff shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="truncate font-medium" dir="ltr">
                {open.name}
              </p>
              <button type="button" onClick={() => setOpen(null)} aria-label="إغلاق" className="rounded-lg p-1.5 text-muted hover:bg-page">
                <X size={20} />
              </button>
            </div>
            {openKind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={open.url} alt={open.name} className="max-h-[80vh] w-full object-contain bg-h-f8f9fc" />
            ) : (
              <iframe title={open.name} src={open.url} className="h-[80vh] w-full bg-h-f8f9fc" />
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

export function OrderFileUpload({ orderId }: { orderId: string }) {
  const [state, formAction, pending] = useActionState(addFiles, null);
  const [names, setNames] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!state?.ok) return;
    setNames([]);
    if (inputRef.current) inputRef.current.value = "";
  }, [state]);

  return (
    <form action={formAction} className="no-print rounded-xl border border-dashed border-brand/40 bg-h-eef6f5 p-4">
      <input type="hidden" name="order_id" value={orderId} />
      <input
        ref={inputRef}
        type="file"
        name="files"
        multiple
        accept="image/*,.pdf,.stl,.ply,.obj,.zip"
        className="sr-only"
        onChange={(event) => setNames(Array.from(event.target.files ?? []).map((file) => file.name))}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => inputRef.current?.click()} className="flex min-w-0 items-center gap-3 text-start">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
            <CloudUpload size={22} />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold">اختار ملف للرفع</span>
            <span className="mt-0.5 block truncate text-[13px] leading-5 text-muted" dir={names.length ? "ltr" : undefined}>
              {names.length
                ? names.join("، ")
                : "صور أو PDF أو ملفات المسح STL و OBJ. لحد 15 ميجا للملف."}
            </span>
          </span>
        </button>
        <button type="submit" disabled={pending || names.length === 0} className={buttonClass("primary")}>
          {pending ? "جاري الرفع..." : names.length > 1 ? `رفع ${formatCount(names.length, NOUNS.file)}` : "رفع الملف"}
        </button>
      </div>
      {state?.error ? (
        <p role="alert" className="mt-3 rounded-lg border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p className="mt-3 rounded-lg border border-h-abefc6 bg-h-ecfdf3 px-3 py-2 text-sm text-ok">{state.ok}</p>
      ) : null}
    </form>
  );
}
