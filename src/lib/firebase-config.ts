// إعدادات تطبيق الويب في Firebase. دي إعدادات عامة للمتصفح، مش أسرار.
// الأولوية لمتغيرات NEXT_PUBLIC_FIREBASE_* لو اتحطت على السيرفر، وإلا بنرجع للقيم الاحتياطية (مشروع blog23-167417)
// عشان الإشعارات الحالية ما تقفش لحد ما المتغيرات تتظبط. الـ service worker بياخد نفس الإعدادات من /firebase-messaging-sw.js.
// ملحوظة: Next بيستبدل process.env.NEXT_PUBLIC_X وقت البناء بس لو اتكتب بالاسم الكامل، فمينفعش نحسبها بمتغير.
export type FirebaseWebConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
};

export const FALLBACK_FIREBASE_CONFIG: FirebaseWebConfig = {
  apiKey: "AIzaSyAQa3Uz4J53YGJXFrq1tMKml_Hy-kr8rV8",
  authDomain: "blog23-167417.firebaseapp.com",
  projectId: "blog23-167417",
  storageBucket: "blog23-167417.appspot.com",
  messagingSenderId: "897040135213",
  appId: "1:897040135213:web:31b8f0c1f4b28636d434a4",
};

function clean(value: string | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

/** الإعدادات من المتغيرات لو كاملة، وإلا الاحتياطي كله (مش خليط من الاتنين) */
export function resolveFirebaseConfig(env: {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}): FirebaseWebConfig {
  const apiKey = clean(env.apiKey);
  const authDomain = clean(env.authDomain);
  const projectId = clean(env.projectId);
  const storageBucket = clean(env.storageBucket);
  const messagingSenderId = clean(env.messagingSenderId);
  const appId = clean(env.appId);
  if (!apiKey || !authDomain || !projectId || !messagingSenderId || !appId) return FALLBACK_FIREBASE_CONFIG;
  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: storageBucket ?? `${projectId}.appspot.com`,
    messagingSenderId,
    appId,
  };
}

export const FIREBASE_CONFIG: FirebaseWebConfig = resolveFirebaseConfig({
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
});

export const FCM_SW_PATH = "/firebase-messaging-sw.js";
