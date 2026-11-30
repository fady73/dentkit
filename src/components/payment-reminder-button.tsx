"use client";

import { MessageCircle } from "lucide-react";
import { buttonClass } from "@/components/ui";

type Props = {
  href: string;
  doctorId: string;
  body: string;
  logAction: (formData: FormData) => Promise<void>;
};

// بيفتح واتساب بالرسالة (wa.me)، وفي نفس الوقت بيسجل التذكير في whatsapp_messages.
export function PaymentReminderButton({ href, doctorId, body, logAction }: Props) {
  function onOpen() {
    const formData = new FormData();
    formData.set("doctor_id", doctorId);
    formData.set("body", body);
    logAction(formData).catch(() => {
      // التسجيل مش شرط لفتح الواتساب
    });
  }

  return (
    <a href={href} target="_blank" rel="noreferrer" onClick={onOpen} className={buttonClass("secondary")}>
      <MessageCircle size={16} />
      تذكير بالمستحق
    </a>
  );
}
