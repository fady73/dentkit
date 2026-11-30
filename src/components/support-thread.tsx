import clsx from "clsx";
import { formatSupportTime } from "@/lib/support";

export type SupportMessage = {
  id: string;
  author_role: "owner" | "admin";
  author_name: string;
  body: string;
  created_at: string;
};

// رسايل التذكرة: رسايلي على جنب، ورسايل الطرف التاني على الجنب التاني
export function SupportThread({ messages, viewer }: { messages: SupportMessage[]; viewer: "owner" | "admin" }) {
  if (messages.length === 0) return <p className="py-10 text-center text-sm text-muted">لسه مفيش رسايل</p>;

  return (
    <ul className="flex flex-col gap-3">
      {messages.map((message) => {
        const mine = message.author_role === viewer;
        return (
          <li
            key={message.id}
            className={clsx(
              "max-w-[85%] rounded-2xl px-4 py-3",
              mine ? "ms-auto bg-h-e6f4f3" : "me-auto border border-line bg-h-ffffff",
            )}
          >
            <p className="mb-1 flex items-center justify-between gap-4 text-[12px] text-muted">
              <span className="font-medium text-ink">{message.author_name}</span>
              <span>{formatSupportTime(message.created_at)}</span>
            </p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{message.body}</p>
          </li>
        );
      })}
    </ul>
  );
}
