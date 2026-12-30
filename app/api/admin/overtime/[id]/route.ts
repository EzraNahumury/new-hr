import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import { readDecisionBody } from "@/lib/approval-decision";
import { getCurrentAdminSession, isCeo } from "@/lib/auth";
import { pool } from "@/lib/db";
import { decideOvertimeAsCeo } from "@/lib/overtime-approval";

type Params = {
  params: Promise<{ id: string }>;
};

// Tahap akhir approval lembur: hanya CEO. Admin/HR lain cuma melihat.
export async function PATCH(request: NextRequest, { params }: Params) {
  const admin = await getCurrentAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!isCeo(admin.email)) {
    return NextResponse.json(
      { error: "Approval lembur hanya oleh atasan lalu CEO. Akun HR hanya bisa melihat." },
      { status: 403 },
    );
  }

  const { id } = await params;
  const input = await readDecisionBody(request);
  if (!input) {
    return NextResponse.json({ error: "Status approval tidak valid." }, { status: 400 });
  }

  const result = await decideOvertimeAsCeo({ overtimeId: Number(id), ceoUserId: admin.id, ...input });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  return NextResponse.json({ success: true });
}

// Admin update tanggal & jam lembur (koreksi data). Total jam dihitung ulang otomatis.
export async function PUT(request: NextRequest, { params }: Params) {
  const admin = await getCurrentAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!isCeo(admin.email)) {
    return NextResponse.json({ error: "Hanya CEO yang bisa mengubah data lembur." }, { status: 403 });
  }

  const { id } = await params;
  const overtimeId = Number(id);

  if (!Number.isInteger(overtimeId) || overtimeId <= 0) {
    return NextResponse.json({ error: "ID lembur tidak valid." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const tanggal = typeof body?.tanggal === "string" ? body.tanggal.trim() : "";
  const jamMulai = typeof body?.jamMulai === "string" ? body.jamMulai.trim() : "";
  const jamSelesai = typeof body?.jamSelesai === "string" ? body.jamSelesai.trim() : "";

  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return NextResponse.json({ error: "Tanggal lembur tidak valid." }, { status: 400 });
  }
  if (!/^\d{2}:\d{2}$/.test(jamMulai) || !/^\d{2}:\d{2}$/.test(jamSelesai)) {
    return NextResponse.json({ error: "Jam lembur tidak valid." }, { status: 400 });
  }

  const start = new Date(`${tanggal}T${jamMulai}:00`);
  const end = new Date(`${tanggal}T${jamSelesai}:00`);
  const diffHours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);

  if (!Number.isFinite(diffHours) || diffHours <= 0) {
    return NextResponse.json(
      { error: "Jam selesai harus lebih besar dari jam mulai." },
      { status: 400 },
    );
  }

  const [existingRows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM lembur WHERE id = ? LIMIT 1",
    [overtimeId],
  );
  if (!existingRows[0]) {
    return NextResponse.json({ error: "Data lembur tidak ditemukan." }, { status: 404 });
  }

  await pool.query<ResultSetHeader>(
    `
      UPDATE lembur
      SET tanggal = ?, jam_mulai = ?, jam_selesai = ?, total_jam = ?
      WHERE id = ?
    `,
    [
      tanggal,
      `${tanggal} ${jamMulai}:00`,
      `${tanggal} ${jamSelesai}:00`,
      diffHours.toFixed(2),
      overtimeId,
    ],
  );

  return NextResponse.json({ success: true });
}
