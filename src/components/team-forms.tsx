"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Copy, KeyRound, Link2, MessageCircle, RefreshCw, X } from "lucide-react";
import { buttonClass, Field, inputClass } from "@/components/ui";
import { changeTechnicianPassword, createInviteLink, createTechnician } from "@/app/(app)/users/actions";
import { INVITE_DAYS } from "@/lib/invite-constants";
import { generatePassword } from "@/lib/password-gen";
import { technicianWhatsAppText, whatsAppShareLink } from "@/lib/team-ui";
import { UpgradeLink } from "@/components/upgrade-link";

// الباسورد بيفضل في ذاكرة المتصفح بس لحد ما المالك يقفل الكارت. السيرفر مبيرجّعوش.

function CopyButton({ value, label = "نسخ" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!value}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        window.setTimeout(() => setDone(false), 1500);
      }}
      className={buttonClass("secondary", "md")}
    >
      {done ? <Check size={16} /> : <Copy size={16} />}
      {done ? "اتنسخ" : label}
    </button>
  );
}

function PasswordWithGenerator({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        name="password"
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
        minLength={8}
        maxLength={72}
        autoComplete="off"
        spellCheck={false}
        dir="ltr"
        className={`${inputClass} min-w-48 flex-1 font-mono`}
      />
      <button type="button" onClick={() => onChange(generatePassword())} className={buttonClass("secondary", "md")}>
        <RefreshCw size={16} />
        توليد باسورد
      </button>
      <CopyButton value={value} />
    </div>
  );
}

function WhatsAppButton({ message }: { message: string }) {
  return (
    <a href={whatsAppShareLink(message)} target="_blank" rel="noreferrer" className={buttonClass("primary", "md")}>
      <MessageCircle size={16} />
      ابعت على واتساب
    </a>
  );
}

type Created = { fullName: string; email: string; password: string };

function Credentials({ created, labName, onDone, doneLabel }: { created: Created; labName: string; onDone: () => void; doneLabel: string }) {
  const [loginUrl, setLoginUrl] = useState("/login");
  useEffect(() => setLoginUrl(`${window.location.origin}/login`), []);
  const message = technicianWhatsAppText({ ...created, labName, loginUrl });
  return (
    <div className="space-y-3 rounded-xl border border-h-abefc6 bg-h-ecfdf3 p-4">
      <p className="text-sm font-medium text-ok">اتحفظ الحساب. ابعت البيانات للفني دلوقتي، الباسورد مش هيظهر تاني.</p>
      <dl className="grid gap-1 text-sm" dir="ltr" style={{ textAlign: "left" }}>
        <div>
          <dt className="inline text-muted">Email: </dt>
          <dd className="inline font-mono">{created.email}</dd>
        </div>
        <div>
          <dt className="inline text-muted">Password: </dt>
          <dd className="inline font-mono">{created.password}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <WhatsAppButton message={message} />
        <CopyButton value={message} label="نسخ الرسالة" />
        <button type="button" onClick={onDone} className={buttonClass("ghost", "md")}>
          {doneLabel}
        </button>
      </div>
    </div>
  );
}

export function CreateTechnicianForm({ labName, upgradeHref }: { labName: string; upgradeHref: string | null }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await createTechnician(data);
      if (result.ok) {
        setCreated({ fullName, email: result.email ?? email, password });
        setFullName("");
        setEmail("");
        setPassword("");
      } else {
        setError({ message: result.error, code: result.code });
      }
    });
  }

  if (created) {
    return <Credentials created={created} labName={labName} onDone={() => setCreated(null)} doneLabel="إضافة فني تاني" />;
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="الاسم">
          <input
            name="full_name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            required
            maxLength={80}
            className={inputClass}
          />
        </Field>
        <Field label="الإيميل" hint="هو اللي هيدخل بيه من صفحة الدخول العادية.">
          <input
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="off"
            className={inputClass}
            dir="ltr"
          />
        </Field>
      </div>
      <Field label="الباسورد" hint="8 حروف على الأقل. اضغط «توليد باسورد» وانسخه، أو اكتب باسورد بنفسك.">
        <PasswordWithGenerator value={password} onChange={setPassword} />
      </Field>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
          <span>{error.message}</span>
          {error.code === "limit" && upgradeHref ? (
            <UpgradeLink href={upgradeHref} className={buttonClass("primary", "sm")}>
              رقّي الآن
            </UpgradeLink>
          ) : null}
        </div>
      ) : null}
      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? "لحظة..." : "إضافة الفني"}
      </button>
    </form>
  );
}

export function TechnicianPasswordButton({
  userId,
  fullName,
  email,
  labName,
}: {
  userId: string;
  fullName: string;
  email: string;
  labName: string;
}) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ password: string; warning?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
    setPassword("");
    setError(null);
    setDone(null);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await changeTechnicianPassword(data);
      if (result.ok) setDone({ password, warning: result.warning });
      else setError(result.error);
    });
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        <KeyRound size={14} />
        تغيير الباسورد
      </button>
      {open ? (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={close}>
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl bg-h-ffffff p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">باسورد جديد للفني {fullName}</h2>
                <p className="mt-1 text-[13px] text-muted" dir="ltr" style={{ textAlign: "right" }}>
                  {email}
                </p>
              </div>
              <button type="button" onClick={close} aria-label="إغلاق" className="rounded-full p-1.5 text-h-667085 hover:bg-h-f2f4f7">
                <X className="size-5" />
              </button>
            </div>
            {done ? (
              <div className="mt-4 space-y-3">
                {done.warning ? <p className="text-sm text-warn">{done.warning}</p> : null}
                <Credentials
                  created={{ fullName, email, password: done.password }}
                  labName={labName}
                  onDone={close}
                  doneLabel="تمام"
                />
              </div>
            ) : (
              <form onSubmit={submit} className="mt-4 space-y-4">
                <input type="hidden" name="user_id" value={userId} />
                <Field label="الباسورد الجديد" hint="مش محتاج تعرف القديم. الفني هيتفصل من كل أجهزته فورًا.">
                  <PasswordWithGenerator value={password} onChange={setPassword} />
                </Field>
                {error ? (
                  <p role="alert" className="rounded-lg border border-h-fda29b bg-h-fef3f2 px-3 py-2 text-sm text-danger">
                    {error}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={close} className={buttonClass("secondary")}>
                    إلغاء
                  </button>
                  <button type="submit" disabled={pending} className={buttonClass("primary")}>
                    {pending ? "لحظة..." : "حفظ الباسورد"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

/** لينك دعوة: الفني بيفتحه ويعمل حسابه بنفسه (من غير ما المالك يكتب إيميل وباسورد) */
export function InviteLinkButton({ labName, disabled }: { labName: string; disabled?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function create() {
    setError(null);
    startTransition(async () => {
      const result = await createInviteLink();
      if (result.ok) setUrl(result.url);
      else setError(result.error);
    });
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("ما قدرناش ننسخ. انسخ اللينك بإيدك.");
    }
  }

  const message = url
    ? [`أهلاً،`, `دي دعوة تنضم لفريق معمل ${labName} على DentKit.`, `افتح اللينك واعمل حسابك (صالح ${INVITE_DAYS} أيام ولمرة واحدة):`, url].join("\n")
    : "";

  return (
    <div className="flex flex-col gap-3">
      {url ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-h-f8f9fc p-3">
          <p className="text-[13px] text-muted">ابعت اللينك ده للفني. بيشتغل مرة واحدة وصالح {INVITE_DAYS} أيام.</p>
          <p dir="ltr" className="break-all rounded-md bg-h-ffffff px-3 py-2 text-[13px]">
            {url}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => copy(url)} className={buttonClass("secondary", "sm")}>
              {copied ? <Check size={16} className="text-ok" /> : <Copy size={16} />}
              {copied ? "اتنسخ" : "نسخ اللينك"}
            </button>
            <a href={whatsAppShareLink(message)} target="_blank" rel="noreferrer" className={buttonClass("primary", "sm")}>
              <MessageCircle size={16} />
              ابعته على واتساب
            </a>
            <button type="button" onClick={() => setUrl(null)} className={buttonClass("ghost", "sm")}>
              لينك تاني
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={create} disabled={pending || disabled} className={buttonClass("primary", "sm")}>
          <Link2 size={16} />
          {pending ? "بنعمل اللينك..." : "اعمل لينك دعوة"}
        </button>
      )}
      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
    </div>
  );
}
