import { NextResponse } from "next/server";

import { addFreelanceSession } from "@/lib/attendance-freelance";
import { getCurrentAdminSession } from "@/lib/auth";

// POST: admin mencatat sesi freelance yang tidak terekam (karyawan lupa absen atau salah memilih
// Reguler). Sesinya masuk antrean atasan; admin tidak menyetujuinya.
export async function POST(request: Request) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const employeeId = Number(body?.karyawanId);
  if (!body || !Number.isInteger(employeeId) || employeeId <= 0) {
    return NextResponse.json({ message: "Karyawan tidak valid." }, { status: 400 });
  }

  try {
    const result = await addFreelanceSession({
      employeeId,
      tanggal: String(body.tanggal ?? ""),
      jamMasuk: String(body.jamMasuk ?? ""),
      jamPulang: String(body.jamPulang ?? ""),
      pekerjaan: String(body.pekerjaan ?? ""),
      approverUserId: String(body.assignedApproverUserId ?? ""),
      allowRegularOverlap: body.izinkanBentrokReguler === true,
      adminUserId: admin.id,
    });
    if (!result.ok) {
      return NextResponse.json(
        { message: result.message, bentrokReguler: result.regularOverlap === true },
        { status: result.status },
      );
    }
    return NextResponse.json({ message: "Sesi freelance ditambahkan, menunggu persetujuan atasan." });
  } catch (error) {
    console.error("addFreelanceSession error", error);
    return NextResponse.json({ message: "Gagal menambah sesi freelance." }, { status: 500 });
  }
}
