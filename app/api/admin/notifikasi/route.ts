import { NextResponse } from "next/server";

import { getCurrentAdminSession } from "@/lib/auth";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/hr-notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getCurrentAdminSession();
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as
    | { action?: string; id?: number }
    | null;
  const action = body?.action;

  if (action === "readAll") {
    await markAllNotificationsRead();
    return NextResponse.json({ ok: true });
  }

  if (action === "read" && typeof body?.id === "number" && Number.isFinite(body.id)) {
    await markNotificationRead(body.id);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ message: "Aksi tidak valid." }, { status: 400 });
}
