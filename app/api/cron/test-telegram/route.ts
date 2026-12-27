import { NextResponse } from "next/server";

import { isTelegramConfigured, sendTelegramMessage } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Tes koneksi Telegram. Dilindungi token (env CRON_SECRET).
//   curl -s "https://hrv2.ayreslab.id/api/cron/test-telegram?token=XXXX"
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, message: "CRON_SECRET belum di-set di environment server." },
      { status: 503 },
    );
  }

  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? request.headers.get("x-cron-token") ?? "";
  if (token !== secret) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  if (!isTelegramConfigured()) {
    return NextResponse.json(
      { ok: false, message: "TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID belum di-set." },
      { status: 503 },
    );
  }

  const result = await sendTelegramMessage(
    "✅ Tes HR Agent — koneksi Telegram berhasil. Laporan keterlambatan harian akan dikirim ke sini tiap 09.00 WIB.",
  );
  return NextResponse.json(
    result.ok ? { ok: true } : { ok: false, message: result.error },
    { status: result.ok ? 200 : 500 },
  );
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
