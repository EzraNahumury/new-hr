import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";
import { ensureOvertimeSchema } from "@/lib/overtime";
import { resolveApproverFor } from "@/lib/approvers";
import { getCurrentEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId, getEmployeeOvertime } from "@/lib/hris";
import { isProductionStaff } from "@/lib/production-roles";
import { jsonNoStore } from "@/lib/api-json";

export const dynamic = "force-dynamic";

// GET /api/employee/overtime — daftar lembur milik karyawan yang login (mobile + web).
export async function GET() {
  const session = await getCurrentEmployeeSession();
  if (!session) return jsonNoStore({ message: "Unauthorized." }, 401);

  const employee = await getEmployeeByUserId(session.userId);
  if (!employee) return jsonNoStore({ message: "Data karyawan tidak ditemukan." }, 404);

  const rows = await getEmployeeOvertime(employee.id);
  return jsonNoStore({ rows });
}

function toDateTimeString(date: string, time: string) {
  return `${date} ${time}:00`;
}

export async function POST(request: NextRequest) {
  // Pengajuan selalu atas nama karyawan yang login. Dulu id karyawan dibaca dari form tanpa cek
  // login sama sekali, jadi siapa pun bisa mengajukan lembur untuk orang lain.
  const session = await getCurrentEmployeeSession();
  if (!session) return NextResponse.json({ error: "Sesi habis. Silakan login lagi." }, { status: 401 });
  const employee = await getEmployeeByUserId(session.userId);
  if (!employee) {
    return NextResponse.json({ error: "Data karyawan tidak ditemukan." }, { status: 404 });
  }
  const karyawanId = employee.id;

  await ensureOvertimeSchema();
  const formData = await request.formData().catch(() => null);

  const tanggal = typeof formData?.get("tanggal") === "string" ? String(formData.get("tanggal")) : "";
  const jamMulai =
    typeof formData?.get("jamMulai") === "string" ? String(formData.get("jamMulai")) : "";
  const jamSelesai =
    typeof formData?.get("jamSelesai") === "string" ? String(formData.get("jamSelesai")) : "";
  const buktiFile = formData?.get("buktiLembur");
  const catatanKaryawan =
    typeof formData?.get("catatanKaryawan") === "string"
      ? String(formData.get("catatanKaryawan")).trim() || null
      : null;
  const approverRaw = formData?.get("assignedApproverUserId");

  const jenisPekerjaan =
    typeof formData?.get("jenisPekerjaan") === "string"
      ? String(formData.get("jenisPekerjaan")).trim() || null
      : null;
  const deadlineRaw = formData?.get("deadline");
  const deadline =
    typeof deadlineRaw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw) ? deadlineRaw : null;
  const namaOrder =
    typeof formData?.get("namaOrder") === "string"
      ? String(formData.get("namaOrder")).trim() || null
      : null;
  const parsePositiveInt = (value: FormDataEntryValue | null | undefined) => {
    if (typeof value !== "string" || value.trim() === "") return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 ? n : null;
  };
  const jumlahQty = parsePositiveInt(formData?.get("jumlahQty"));
  const targetSebelumLembur = parsePositiveInt(formData?.get("targetSebelumLembur"));
  const targetSetelahLembur = parsePositiveInt(formData?.get("targetSetelahLembur"));

  if (!tanggal || !jamMulai || !jamSelesai) {
    return NextResponse.json({ error: "Tanggal dan jam lembur wajib diisi." }, { status: 400 });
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

  // Tidak boleh apply lembur yang BERTUMPUK waktunya dengan lembur lain di tanggal yang sama
  // (kecuali yang sudah ditolak). Harus selesaikan lembur sebelumnya dulu; lembur lanjutan yang
  // tidak overlap (mis. 17:00-23:00 lalu 23:00-24:00) tetap boleh. Overlap = mulai < akhirBaru
  // DAN selesai > mulaiBaru (adjacency tepat di batas jam tidak dihitung overlap).
  const newStartDt = toDateTimeString(tanggal, jamMulai);
  const newEndDt = toDateTimeString(tanggal, jamSelesai);
  const [overlapRows] = await pool.query<RowDataPacket[]>(
    `
      SELECT DATE_FORMAT(jam_mulai, '%H:%i') AS hm, DATE_FORMAT(jam_selesai, '%H:%i') AS hs
      FROM lembur
      WHERE karyawan_id = ?
        AND tanggal = ?
        AND status_approval <> 'rejected'
        AND jam_mulai < ?
        AND jam_selesai > ?
      ORDER BY jam_mulai ASC
      LIMIT 1
    `,
    [karyawanId, tanggal, newEndDt, newStartDt],
  );
  if (overlapRows[0]) {
    const ex = overlapRows[0] as RowDataPacket & { hm: string; hs: string };
    return NextResponse.json(
      {
        error: `Lembur bertumpuk dengan pengajuan sebelumnya (${ex.hm}-${ex.hs}) di tanggal yang sama. Selesaikan dulu lembur sebelumnya; lembur lanjutan hanya boleh setelah jam ${ex.hs}.`,
      },
      { status: 409 },
    );
  }

  const isProduksi = isProductionStaff(employee);
  // Diwajibkan di sini hanya untuk divisi "Produksi" (nama lama). Untuk nama baru cukup form web yang
  // mewajibkannya: aplikasi versi lama belum menampilkan kolomnya, jadi pengajuannya akan selalu ditolak.
  const produksiWajib = (employee.divisi ?? "").trim().toLowerCase() === "produksi";

  if (!jenisPekerjaan) {
    return NextResponse.json({ error: "Jenis pekerjaan wajib diisi." }, { status: 400 });
  }
  if (!deadline) {
    return NextResponse.json({ error: "Deadline wajib diisi (format YYYY-MM-DD)." }, { status: 400 });
  }
  if (produksiWajib) {
    if (!namaOrder) {
      return NextResponse.json({ error: "Nama order wajib diisi untuk divisi Produksi." }, { status: 400 });
    }
    if (jumlahQty === null) {
      return NextResponse.json({ error: "Jumlah QTY wajib diisi untuk divisi Produksi." }, { status: 400 });
    }
    if (targetSebelumLembur === null) {
      return NextResponse.json({ error: "Target sebelum lembur wajib diisi untuk divisi Produksi." }, { status: 400 });
    }
    if (targetSetelahLembur === null) {
      return NextResponse.json({ error: "Target setelah lembur wajib diisi untuk divisi Produksi." }, { status: 400 });
    }
  }

  // Alur (aturan owner 29 Des 2026): atasan dulu, lalu CEO ("double"). Pengajuan yang langsung ke
  // CEO (Manager, atau belum ada atasan terdaftar) cukup satu tahap ("single").
  const approver = await resolveApproverFor(
    {
      userId: session.userId,
      jabatan: employee.jabatan,
      divisi: employee.divisi,
      departemen: employee.departemen,
      unit: employee.unit ?? null,
    },
    typeof approverRaw === "string" ? approverRaw : null,
  );
  if (!approver.ok) {
    return NextResponse.json({ error: approver.error }, { status: 400 });
  }
  const finalApproverId = approver.userId;
  const approvalFlow: "single" | "double" =
    approver.isCeo || approver.userId === null ? "single" : "double";

  const buktiLembur =
    buktiFile instanceof File && buktiFile.size > 0
      ? await saveUploadedFile(buktiFile, "overtime")
      : null;

  const initialFirstApprovalStatus = approvalFlow === "double" ? "pending" : null;

  await pool.query<ResultSetHeader>(
    `
      INSERT INTO lembur (
        karyawan_id,
        tanggal,
        jam_mulai,
        jam_selesai,
        total_jam,
        bukti_lembur,
        status_approval,
        approved_by,
        catatan_atasan,
        assigned_approver_user_id,
        catatan_karyawan,
        jenis_pekerjaan,
        deadline,
        nama_order,
        jumlah_qty,
        target_sebelum_lembur,
        target_setelah_lembur,
        approval_flow,
        first_approval_status
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      karyawanId,
      tanggal,
      toDateTimeString(tanggal, jamMulai),
      toDateTimeString(tanggal, jamSelesai),
      diffHours.toFixed(2),
      buktiLembur,
      finalApproverId,
      catatanKaryawan,
      jenisPekerjaan,
      deadline,
      isProduksi ? namaOrder : null,
      isProduksi ? jumlahQty : null,
      isProduksi ? targetSebelumLembur : null,
      isProduksi ? targetSetelahLembur : null,
      approvalFlow,
      initialFirstApprovalStatus,
    ],
  );

  return NextResponse.json({ success: true });
}
