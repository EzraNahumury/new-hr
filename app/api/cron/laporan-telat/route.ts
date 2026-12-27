import { NextResponse } from "next/server";

import { getJakartaDate } from "@/lib/attendance";
import { generateLateReportForDate } from "@/lib/hr-notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dipicu oleh cron eksternal (hPanel Hostinger) tiap 09:00 WIB:
//   curl -s "https://hrv2.ayreslab.id/api/cron/laporan-telat?token=XXXX"
// Dilindungi token (env CRON_SECRET). Idempotent: aman dipanggil berkali-kali.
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

  const dateParam = url.searchParams.get("date");
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : getJakartaDate();

  try {
    const { jumlah } = await generateLateReportForDate(date);
    return NextResponse.json({ ok: true, date, jumlah });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal membuat laporan.";
    console.error("cron laporan-telat error", error);
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
