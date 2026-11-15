import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");

  if (error) {
    return new NextResponse(
      `<html><body style="font-family:sans-serif;padding:40px;"><h2>เกิดข้อผิดพลาด: ${error}</h2></body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  if (!code) {
    return new NextResponse(
      `<html><body style="font-family:sans-serif;padding:40px;"><h2>ไม่พบ authorization code</h2></body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { error: "ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID หรือ GOOGLE_CLIENT_SECRET" },
      { status: 500 }
    );
  }

  const redirectUri = `${origin}/api/google/callback`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  const tokenData = await tokenRes.json();

  if (!tokenRes.ok || !tokenData.refresh_token) {
    return new NextResponse(
      `<html><body style="font-family:sans-serif;padding:40px;max-width:640px;">
        <h2 style="color:#dc2626;">ไม่สามารถรับ Refresh Token ได้</h2>
        <pre style="background:#f1f5f9;padding:16px;border-radius:8px;overflow:auto;">${JSON.stringify(
          tokenData,
          null,
          2
        )}</pre>
        <p>ลองไปที่ <a href="/api/google/auth">/api/google/auth</a> อีกครั้งครับ</p>
      </body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const refreshToken = String(tokenData.refresh_token);

  return new NextResponse(
    `<html>
      <body style="font-family:system-ui,sans-serif;padding:40px;max-width:680px;margin:auto;background:#f8fafc;">
        <div style="background:white;padding:28px;border-radius:16px;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(0,0,0,0.05);">
          <h2 style="color:#059669;margin-top:0;">เชื่อมต่อ Google Calendar สำเร็จ!</h2>
          <p style="color:#334155;">คัดลอกบรรทัดด้านล่างนี้ไปเพิ่มในไฟล์ <code>.env.local</code> (และใน Environment Variables บน Vercel) จากนั้นรีสตาร์ท <code>npm run dev</code>:</p>
          <pre id="tokenBox" style="background:#0f172a;color:#38bdf8;padding:16px;border-radius:10px;overflow-x:auto;font-size:13px;">GOOGLE_REFRESH_TOKEN=${refreshToken}</pre>
          <button onclick="navigator.clipboard.writeText(document.getElementById('tokenBox').innerText);this.innerText='คัดลอกแล้ว!'" style="background:#f97316;color:white;border:none;padding:10px 18px;border-radius:8px;font-weight:600;cursor:pointer;">คัดลอกค่า</button>
        </div>
      </body>
    </html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
