import { Link2 } from "lucide-react";
import clsx from "clsx";
import { CopyLinkButton } from "@/components/copy-link-button";

export function CaseLink({ url, wide = false }: { url: string; wide?: boolean }) {
  const short = url.replace(/^https?:\/\//, "");

  return (
    <div className="inline-flex h-10 max-w-full items-center rounded-lg border border-line bg-h-ffffff shadow-sm">
      <Link2 size={15} className="ms-3 shrink-0 text-brand" />
      <span className={clsx("min-w-0 truncate px-2 text-sm", wide ? "max-w-md" : "max-w-[200px]")} dir="ltr">
        {short}
      </span>
      <CopyLinkButton url={url} icon />
    </div>
  );
}
