import { Card } from "@/components/ui";

export const metadata = { title: "تأكيد الدفع | DentKit" };

export default async function PaymentCompletePage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return (
    <div className="mx-auto max-w-xl py-10">
      <Card className="p-6 text-center">
        <h1 className="text-2xl font-semibold">جارٍ تأكيد الدفع</h1>
        <p className="mt-3 leading-7 text-muted">
          شكرًا لك. هنفعّل الاشتراك تلقائيًا فور وصول تأكيد الدفع من XPay، وقد يستغرق ذلك لحظات قليلة.
        </p>
        <p className="mt-4 text-xs text-muted">رقم العملية: {sessionId}</p>
        <a href="/subscription" className="mt-6 inline-block text-sm font-semibold text-brand">
          العودة إلى الاشتراك
        </a>
      </Card>
    </div>
  );
}
