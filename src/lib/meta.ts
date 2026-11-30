// Meta Graph API. للسيرفر بس.

export function graphBase(): string {
  return `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || "v21.0"}`;
}

export function isMetaAppConfigured(): boolean {
  return Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.NEXT_PUBLIC_META_CONFIG_ID);
}

type GraphResult<T> = { ok: true; data: T } | { ok: false; error: string };
type GraphJson = { error?: { message?: string; error_user_msg?: string } };

async function graph<T>(
  path: string,
  options: { method?: "GET" | "POST"; token?: string; body?: unknown } = {},
): Promise<GraphResult<T>> {
  try {
    const response = await fetch(`${graphBase()}${path}`, {
      method: options.method ?? "GET",
      headers: {
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
    const json = (await response.json().catch(() => ({}))) as T & GraphJson;
    if (!response.ok) {
      return { ok: false, error: json.error?.error_user_msg || json.error?.message || `HTTP ${response.status}` };
    }
    return { ok: true, data: json };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "فشل الاتصال بـ Meta" };
  }
}

// Embedded Signup: الكود اللي بيرجع من نافذة Meta بيتبدل بتوكن للمعمل
export function exchangeSignupCode(code: string) {
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID ?? "",
    client_secret: process.env.META_APP_SECRET ?? "",
    code,
  });
  return graph<{ access_token: string }>(`/oauth/access_token?${params.toString()}`);
}

export function fetchPhoneInfo(phoneNumberId: string, token: string) {
  return graph<{ display_phone_number?: string; verified_name?: string }>(
    `/${phoneNumberId}?fields=display_phone_number,verified_name`,
    { token },
  );
}

// يخلي الـ app يستقبل رسايل وإشعارات الحساب ده
export function subscribeWaba(wabaId: string, token: string) {
  return graph<{ success?: boolean }>(`/${wabaId}/subscribed_apps`, { method: "POST", token });
}

export type TemplateSpec = { name: string; body: string; examples: string[] };

// بيسجل قالب في حساب الواتساب بتاع المعمل. Meta بتراجعه قبل ما يتبعت.
export function createTemplate(wabaId: string, token: string, spec: TemplateSpec) {
  return graph<{ id?: string; status?: string }>(`/${wabaId}/message_templates`, {
    method: "POST",
    token,
    body: {
      name: spec.name,
      language: "ar",
      category: "UTILITY",
      components: [{ type: "BODY", text: spec.body, example: { body_text: [spec.examples] } }],
    },
  });
}
