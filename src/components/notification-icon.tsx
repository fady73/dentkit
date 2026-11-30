import {
  AlertTriangle,
  Ban,
  Banknote,
  Bell,
  CalendarClock,
  Clock3,
  CreditCard,
  FilePlus2,
  Gauge,
  Inbox,
  ShieldAlert,
  UserCheck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import clsx from "clsx";
import { metaFor, type NotificationTone } from "@/lib/notification-view";

const ICONS: Record<string, LucideIcon> = {
  inbox: Inbox,
  "file-plus": FilePlus2,
  clock: Clock3,
  wrench: Wrench,
  banknote: Banknote,
  alert: AlertTriangle,
  calendar: CalendarClock,
  shield: ShieldAlert,
  gauge: Gauge,
  card: CreditCard,
  ban: Ban,
  "user-check": UserCheck,
  bell: Bell,
};

const TONES: Record<NotificationTone, string> = {
  teal: "bg-h-e6f4f3 text-brand",
  blue: "bg-h-eff4ff text-info",
  amber: "bg-h-fffaeb text-warn",
  red: "bg-h-fef3f2 text-danger",
};

export function NotificationIcon({ kind, size = 18, className }: { kind: string; size?: number; className?: string }) {
  const meta = metaFor(kind);
  const Icon = ICONS[meta.icon] ?? Bell;
  return (
    <span className={clsx("flex size-9 shrink-0 items-center justify-center rounded-xl", TONES[meta.tone], className)}>
      <Icon size={size} />
    </span>
  );
}
