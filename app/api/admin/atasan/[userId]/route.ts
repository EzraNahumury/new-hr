import { NextRequest, NextResponse } from "next/server";

import { getAtasanOverview } from "@/lib/atasan";
import { getCurrentAdminSession } from "@/lib/auth";
import { listMasterLookup } from "@/lib/master-lookup";
import { ALL_UNITS, setExtraDivisi, type DivisiAssignment } from "@/lib/team-scope";

type Params = { params: Promise<{ userId: string }> };

// Satu isian: { divisi, unit } atau cukup nama divisinya (= semua unit).
function parseAssignment(value: unknown): DivisiAssignment | null {
  if (typeof value === "string") return { divisi: value, unit: ALL_UNITS };
  if (!value || typeof value !== "object") return null;
  const { divisi, unit } = value as Record<string, unknown>;
  if (typeof divisi !== "string" || typeof unit !== "string") return null;
  return { divisi, unit };
}

// PUT { divisi: [{ divisi, unit }] }: divisi tambahan yang dipegang seorang atasan. unit "*" = semua unit.
export async function PUT(request: NextRequest, { params }: Params) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const userId = Number((await params).userId);
  const body = (await request.json().catch(() => null)) as { divisi?: unknown } | null;
  const parsed = Array.isArray(body?.divisi) ? body.divisi.map(parseAssignment) : null;
  if (!parsed || parsed.some((a) => a === null)) {
    return NextResponse.json({ message: "Daftar divisi tidak valid." }, { status: 400 });
  }
  const assignments = parsed as DivisiAssignment[];

  const [{ atasan, divisiOptions }, masterUnit] = await Promise.all([
    getAtasanOverview(),
    listMasterLookup("unit"),
  ]);
  if (!atasan.some((a) => a.userId === userId)) {
    return NextResponse.json({ message: "Akun ini bukan atasan aktif." }, { status: 404 });
  }
  for (const a of assignments) {
    const option = divisiOptions.find((o) => o.divisi === a.divisi);
    if (!option) {
      return NextResponse.json({ message: `Divisi "${a.divisi}" tidak ada di Master Divisi.` }, { status: 400 });
    }
    const knownUnit =
      a.unit === ALL_UNITS ||
      option.units.some((u) => u.unit === a.unit) ||
      masterUnit.some((m) => m.value.trim() === a.unit);
    if (!knownUnit) {
      return NextResponse.json({ message: `Unit "${a.unit}" tidak ada di Master Unit.` }, { status: 400 });
    }
  }

  try {
    await setExtraDivisi(userId, assignments, admin.id);
    return NextResponse.json({ message: "Divisi atasan disimpan." });
  } catch (error) {
    console.error("setExtraDivisi error", error);
    return NextResponse.json({ message: "Gagal menyimpan divisi atasan." }, { status: 500 });
  }
}
