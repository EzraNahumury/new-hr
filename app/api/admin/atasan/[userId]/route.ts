import { NextRequest, NextResponse } from "next/server";

import { getAtasanOverview } from "@/lib/atasan";
import { getCurrentAdminSession } from "@/lib/auth";
import { setExtraDivisi } from "@/lib/team-scope";

type Params = { params: Promise<{ userId: string }> };

// PUT { divisi: string[] }: divisi tambahan yang dipegang seorang atasan.
export async function PUT(request: NextRequest, { params }: Params) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const userId = Number((await params).userId);
  const body = (await request.json().catch(() => null)) as { divisi?: unknown } | null;
  if (!Array.isArray(body?.divisi) || !body.divisi.every((d) => typeof d === "string")) {
    return NextResponse.json({ message: "Daftar divisi tidak valid." }, { status: 400 });
  }
  const divisi = body.divisi as string[];

  const { atasan, divisiOptions } = await getAtasanOverview();
  if (!atasan.some((a) => a.userId === userId)) {
    return NextResponse.json({ message: "Akun ini bukan atasan aktif." }, { status: 404 });
  }
  const unknown = divisi.find((d) => !divisiOptions.includes(d));
  if (unknown !== undefined) {
    return NextResponse.json({ message: `Divisi "${unknown}" tidak ada di Master Divisi.` }, { status: 400 });
  }

  try {
    await setExtraDivisi(userId, divisi, admin.id);
    return NextResponse.json({ message: "Divisi atasan disimpan." });
  } catch (error) {
    console.error("setExtraDivisi error", error);
    return NextResponse.json({ message: "Gagal menyimpan divisi atasan." }, { status: 500 });
  }
}
