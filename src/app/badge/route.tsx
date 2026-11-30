import { ImageResponse } from "next/og";

// أيقونة صغيرة بلون واحد على خلفية شفافة. أندرويد بيعرضها في شريط الإشعارات.
export async function GET() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center" }}>
        <svg width={80} height={80} viewBox="0 0 24 24">
          <path
            fill="#ffffff"
            d="M6.5 3C4.5 3 3.5 5 3.5 7.5C3.5 10 5 12 5.5 14.5C6 17 6.5 21 9 21C10.5 21 10.7 17.5 12 17.5C13.3 17.5 13.5 21 15 21C17.5 21 18 17 18.5 14.5C19 12 20.5 10 20.5 7.5C20.5 5 19.5 3 17.5 3C15.5 3 14 4 12 4C10 4 8.5 3 6.5 3Z"
          />
        </svg>
      </div>
    ),
    { width: 96, height: 96 },
  );
}
