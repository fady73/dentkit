import Link from "next/link";
import { DoctorFields } from "@/components/doctor-fields";
import { SubmitForm } from "@/components/submit-form";
import { Card, PageHeader, buttonClass } from "@/components/ui";
import { requireSession } from "@/lib/session";
import { createDoctor } from "../actions";

export const metadata = { title: "دكتور جديد | DentKit" };

export default async function NewDoctorPage() {
  await requireSession();
  return (
    <>
      <PageHeader title="دكتور جديد" subtitle="الدكتور سجل عندك بس، مفيش له حساب دخول." />
      <Card className="max-w-[720px] p-6">
        <SubmitForm
          action={createDoctor}
          submitLabel="حفظ"
          footerExtra={
            <Link href="/doctors" className={buttonClass("secondary")}>
              إلغاء
            </Link>
          }
        >
          <DoctorFields />
        </SubmitForm>
      </Card>
    </>
  );
}
