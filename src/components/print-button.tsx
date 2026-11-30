"use client";

import { Printer } from "lucide-react";
import { buttonClass } from "@/components/ui";

export function PrintButton({
  label = "طباعة",
  variant = "secondary",
}: {
  label?: string;
  variant?: "primary" | "secondary";
}) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass(variant)}>
      <Printer size={18} />
      {label}
    </button>
  );
}
