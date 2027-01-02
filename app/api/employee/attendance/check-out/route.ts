import { NextResponse } from "next/server";
import { RowDataPacket } from "mysql2";
import { pool } from "@/lib/db";
import { getCurrentEmployeeSession } from "@/lib/auth";
import {
  detectTokoGudangShiftFinal,
  ensureAttendanceShiftSupport,
  ensureShiftDefsLoaded,
  getJakartaDate,
  getJakartaDateTime,
  isAttendanceApprovalRuleActive,
  isDurationUnderMinutes,
  isEarlyLeaveByTime,
  isTokoGudangPlacement,
  PARTIME_MIN_WORK_MINUTES,
  saveAttendancePhoto,
} from "@/lib/attendance";
import { resolveApproverFor } from "@/lib/approvers";
import {
  FREELANCE_APPROVAL_JENIS,
  getOpenFreelanceSession,
  isFreelanceEmployee,
} from "@/lib/attendance-freelance";
import { checkGeofence, MAX_GEOFENCE_RADIUS_METERS } from "@/lib/geofence";
import { getScheduledShiftForDate } from "@/lib/jadwal-karyawan";

// absensi.keterangan = VARCHAR(255); lebih panjang dari itu ditolak MySQL dan presensi gagal.
const MAX_NOTE_LENGTH = 255;

// Telat lalu pulang awal di hari yang sama: alasan telat masih dinilai atasan, jadi jangan tertimpa
// alasan pulang awal. Keduanya disimpan di satu kolom, masing-masing dipotong bila kepanjangan.
function joinReasons(late: string | null, early: string | null) {
  if (!late?.trim() || !early) return early;
  const [lateLabel, earlyLabel] = ["Telat: ", " / Pulang awal: "];
  const room = MAX_NOTE_LENGTH - lateLabel.length - earlyLabel.length;
  const lateText = late.trim().slice(0, Math.max(Math.floor(room / 2), room - early.length));
  return lateLabel + lateText + earlyLabel + early.slice(0, room - lateText.length);
}

type EmployeeRow = RowDataPacket & {
  id: number;
  penempatan: string | null;
  penempatan_extra: string | null;
  divisi: string | null;
  sub_divisi: string | null;
  departemen: string | null;
  unit: string | null;
  jabatan: string | null;
  status_kepegawaian: string | null;
};

type AttendanceRow = RowDataPacket & {
  id: number;
  jam_masuk: Date | null;
  jam_masuk_str: string | null;
  jam_pulang: Date | null;
  status_absensi: string | null;
  terlambat_menit: number | null;
  keterangan: string | null;
  butuh_approval: number | null;
  approval_status: string | null;
  assigned_approver_user_id: number | null;
};

export async function POST(request: Request) {
  try {
    await ensureAttendanceShiftSupport();
    await ensureShiftDefsLoaded(); // merge jam shift custom sebelum hitung PA

    const session = await getCurrentEmployeeSession();

    if (!session) {
      return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
    }

    const body = (await request.json()) as {
      photoDataUrl?: string;
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      keterangan?: string;
      assignedApproverUserId?: string;
    };

    if (!body.photoDataUrl || typeof body.latitude !== "number" || typeof body.longitude !== "number") {
      return NextResponse.json(
        { message: "Selfie dan lokasi wajib dikirim." },
        { status: 400 },
      );
    }

    const [employeeRows] = await pool.query<EmployeeRow[]>(
      "SELECT id, penempatan, penempatan_extra, divisi, sub_divisi, departemen, unit, jabatan, status_kepegawaian FROM karyawan WHERE user_id = ? LIMIT 1",
      [session.userId],
    );

    const employee = employeeRows[0];

    if (!employee) {
      return NextResponse.json({ message: "Data karyawan tidak ditemukan." }, { status: 404 });
    }

    // Baca SEMUA penempatan (utama + tambahan) supaya karyawan bisa check-out dari lokasi
    // ke-2/ke-3 yang sudah di-set, dan WFA (di mana pun) tetap dibebaskan. Konsisten dgn check-in.
    const allPlacements = [
      employee.penempatan,
      ...(employee.penempatan_extra ? employee.penempatan_extra.split(",").map((s) => s.trim()) : []),
    ].filter(Boolean) as string[];

    const geofence = checkGeofence(allPlacements, body.latitude, body.longitude, body.accuracy);
    if (!geofence.valid) {
      return NextResponse.json(
        {
          message: geofence.message,
          geofence: {
            reason: geofence.reason,
            distanceMeters: geofence.distanceMeters,
            maxRadiusMeters: geofence.location?.radiusMeters ?? MAX_GEOFENCE_RADIUS_METERS,
            targetLabel: geofence.location?.label ?? null,
            targetLatitude: geofence.location?.latitude ?? null,
            targetLongitude: geofence.location?.longitude ?? null,
            placement: geofence.placement,
          },
        },
        { status: 403 },
      );
    }

    const attendanceDate = getJakartaDate();
    const attendanceDateTime = getJakartaDateTime();

    const [attendanceRows] = await pool.query<AttendanceRow[]>(
      `
        SELECT id, jam_masuk, jam_pulang, status_absensi,
               DATE_FORMAT(jam_masuk, '%H:%i') AS jam_masuk_str,
               terlambat_menit, keterangan,
               butuh_approval, approval_status, assigned_approver_user_id
        FROM absensi
        WHERE karyawan_id = ? AND tanggal = ?
        LIMIT 1
      `,
      [employee.id, attendanceDate],
    );

    const attendance = attendanceRows[0];

    if (attendance?.status_absensi === "sakit") {
      return NextResponse.json(
        { message: "Status sakit hari ini sudah tercatat. Presensi pulang tidak diperlukan." },
        { status: 409 },
      );
    }

    if (attendance?.status_absensi === "izin") {
      return NextResponse.json(
        { message: "Status izin/off hari ini sudah tercatat. Presensi pulang tidak diperlukan." },
        { status: 409 },
      );
    }

    if (!attendance?.jam_masuk || attendance.jam_pulang) {
      // Karyawan dual sering lupa mengganti role saat pulang: arahkan ke sesi freelance-nya.
      const openFreelance = await getOpenFreelanceSession(employee.id);
      return NextResponse.json(
        {
          message: openFreelance
            ? `Yang masih berjalan sesi freelance (masuk ${openFreelance.jamMasuk}). Pilih "Freelance" di kolom Absen sebagai, lalu kirim lagi.`
            : attendance?.jam_masuk
              ? "Presensi pulang hari ini sudah tercatat."
              : "Presensi masuk hari ini belum tercatat.",
        },
        { status: 409 },
      );
    }

    const checkOutTime = attendanceDateTime.split(" ")[1];
    const keterangan = body.keterangan?.trim().slice(0, MAX_NOTE_LENGTH) || null;

    // Placement yang benar-benar dipakai = hasil geofence (lokasi tempat karyawan berada),
    // bukan sekadar penempatan utama. Supaya deteksi shift Toko/Gudang/JNE ikut lokasi aktual.
    const detectedPlacement = geofence.placement ?? employee.penempatan;
    const subDivLower = (employee.sub_divisi ?? "").trim().toLowerCase();
    const isMedia = subDivLower === "media";
    const isHostlive = subDivLower === "hostlive";
    const isAdvertiser = subDivLower === "advertiser";
    const isFreelance = isFreelanceEmployee(employee);
    // Partime: presensi BEBAS setiap hari, wajib kerja 5 jam. PA dinilai dari DURASI kerja
    // (pulang < masuk + 5 jam), bukan dari jam pulang tetap.
    const isPartime = (employee.status_kepegawaian ?? "").trim().toLowerCase() === "partime";
    const isJne = detectedPlacement === "JNE";
    const isShiftEligible =
      isTokoGudangPlacement(detectedPlacement) || isMedia || isHostlive || isAdvertiser || isJne;

    // Jadwal dicek berdasar karyawan (bukan placement) supaya konsisten dengan check-in.
    const scheduledShift = !isFreelance
      ? await getScheduledShiftForDate(employee.id, attendanceDate)
      : null;
    // Non-shift (office, penjahit) pakai jam kerja standar "pagi" (pulang 16:30) sebagai
    // acuan pulang awal. Freelance dikecualikan.
    const effectiveScheduledShift =
      isPartime
        ? "partime"
        : scheduledShift && scheduledShift !== "libur"
          ? scheduledShift
          : !isFreelance
            ? "pagi"
            : null;

    // Hanya freelance yang fleksibel (tidak terikat jam pulang).
    const isHalfDay = attendance.status_absensi === "setengah_hari";
    const earlyLeaveFlagged =
      !isFreelance &&
      !isHalfDay &&
      (isPartime
        ? isDurationUnderMinutes(attendance.jam_masuk_str, checkOutTime, PARTIME_MIN_WORK_MINUTES)
        : isEarlyLeaveByTime(attendance.jam_masuk_str, checkOutTime, effectiveScheduledShift));

    // ── Approval pulang awal (aturan baru per 5 Juli 2026) ──
    // Pulang awal (non-freelance) wajib approval atasan. Kalau sudah ada approval telat yang
    // pending, cukup gabung (telat_pulang_awal); kalau belum ada, minta atasan tujuan baru.
    const ruleActive = isAttendanceApprovalRuleActive(attendanceDate);
    const existingPending = attendance.butuh_approval === 1 && attendance.approval_status === "pending";
    const existingFinal =
      attendance.butuh_approval === 1 &&
      (attendance.approval_status === "approved" || attendance.approval_status === "rejected");
    const needsEarlyApproval = earlyLeaveFlagged && ruleActive && !isFreelance && !existingFinal;

    // Freelance (aturan owner 29 Des 2026): wajib mencatat pekerjaan yang dikerjakan dan jamnya
    // baru dibayar setelah disetujui atasan. Memakai bendera `needApproval` yang sama dengan
    // pulang awal supaya aplikasi lama pun menampilkan kolom keterangan + atasan.
    let freelanceApproverUserId: number | null = null;
    if (isFreelance) {
      if (!keterangan) {
        return NextResponse.json(
          { message: "Isi dulu pekerjaan yang kamu kerjakan hari ini.", needApproval: true },
          { status: 400 },
        );
      }
      const approver = await resolveApproverFor(
        { ...employee, userId: session.userId },
        body.assignedApproverUserId ?? null,
        { legacyAdminToCeo: true },
      );
      if (!approver.ok) {
        return NextResponse.json({ message: approver.error, needApproval: true }, { status: 400 });
      }
      freelanceApproverUserId = approver.userId;
    }

    // Parameter approval baru yang perlu ditulis (null = tidak diubah).
    let earlyButuhApproval: number | null = null;
    let earlyApprovalStatus: string | null = null;
    let earlyApprovalJenis: string | null = null;
    let earlyAssignedApprover: number | null = null;

    if (earlyLeaveFlagged && !keterangan) {
      return NextResponse.json(
        {
          message: "Kamu pulang lebih awal dari jadwal. Wajib mengisi keterangan (alasan) sebelum submit.",
          needApproval: needsEarlyApproval,
          // Penanda server: ini kasus PULANG AWAL → frontend wajib menampilkan kolom keterangan
          // (deteksi pulang-awal di client bisa meleset untuk shift tertentu).
          earlyLeave: true,
        },
        { status: 400 },
      );
    }

    if (needsEarlyApproval) {
      if (existingPending) {
        // Sudah ada approval telat pending → gabung jadi telat + pulang awal, approver tetap.
        earlyApprovalJenis = "telat_pulang_awal";
      } else {
        // Belum ada approval (tadi masuk tepat waktu) → minta atasan tujuan.
        const approver = await resolveApproverFor(
          { ...employee, userId: session.userId },
          body.assignedApproverUserId ?? null,
          { legacyAdminToCeo: true },
        );
        if (!approver.ok) {
          return NextResponse.json({ message: approver.error, needApproval: true }, { status: 400 });
        }
        earlyButuhApproval = 1;
        earlyApprovalStatus = "pending";
        earlyApprovalJenis = "pulang_awal";
        earlyAssignedApprover = approver.userId;
      }
    }

    const note =
      earlyLeaveFlagged && Number(attendance.terlambat_menit) > 0
        ? joinReasons(attendance.keterangan, keterangan)
        : keterangan;
    const photoPath = await saveAttendancePhoto(body.photoDataUrl, employee.id, "out");

    // D1: tulis presensi pulang + approval pulang-awal dalam SATU transaksi (atomik), supaya
    // tidak pernah ada kondisi "jam pulang tersimpan tapi flag approval gagal tertulis".
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      if (isShiftEligible && attendance.jam_masuk_str) {
        const finalShift =
          effectiveScheduledShift ??
          detectTokoGudangShiftFinal(attendance.jam_masuk_str, checkOutTime);

        await connection.query(
          `
            UPDATE absensi
            SET
              jam_pulang = ?,
              foto_pulang = ?,
              latitude_pulang = ?,
              longitude_pulang = ?,
              shift = ?,
              keterangan = COALESCE(NULLIF(?, ''), keterangan)
            WHERE id = ?
          `,
          [attendanceDateTime, photoPath, body.latitude, body.longitude, finalShift, note, attendance.id],
        );
      } else {
        await connection.query(
          `
            UPDATE absensi
            SET
              jam_pulang = ?,
              foto_pulang = ?,
              latitude_pulang = ?,
              longitude_pulang = ?,
              keterangan = COALESCE(NULLIF(?, ''), keterangan)
            WHERE id = ?
          `,
          [attendanceDateTime, photoPath, body.latitude, body.longitude, note, attendance.id],
        );
      }

      // Tulis/gabung approval pulang awal bila perlu (masih dalam transaksi yang sama).
      if (needsEarlyApproval) {
        if (earlyButuhApproval !== null) {
          // Belum ada approval sebelumnya → set baru (pulang awal).
          await connection.query(
            `UPDATE absensi
               SET butuh_approval = ?, approval_status = ?, approval_jenis = ?, assigned_approver_user_id = ?
             WHERE id = ?`,
            [earlyButuhApproval, earlyApprovalStatus, earlyApprovalJenis, earlyAssignedApprover, attendance.id],
          );
        } else if (earlyApprovalJenis) {
          // Sudah ada approval telat pending → gabung jenis jadi telat_pulang_awal.
          await connection.query(`UPDATE absensi SET approval_jenis = ? WHERE id = ?`, [
            earlyApprovalJenis,
            attendance.id,
          ]);
        }
      }

      if (isFreelance) {
        await connection.query(
          `UPDATE absensi
             SET butuh_approval = 1, approval_status = 'pending', approval_jenis = ?,
                 assigned_approver_user_id = ?
           WHERE id = ?`,
          [FREELANCE_APPROVAL_JENIS, freelanceApproverUserId, attendance.id],
        );
      }

      await connection.commit();
    } catch (txError) {
      await connection.rollback();
      throw txError;
    } finally {
      connection.release();
    }

    if (needsEarlyApproval) {
      return NextResponse.json({
        message:
          "Presensi pulang tercatat, tapi karena pulang lebih awal perlu approval atasan. Kehadiran dihitung setelah di-approve.",
        needApproval: true,
      });
    }

    if (isFreelance) {
      return NextResponse.json({
        message: "Presensi pulang tersimpan. Jam kerja dihitung setelah disetujui atasan.",
      });
    }

    return NextResponse.json({ message: "Presensi pulang berhasil disimpan." });
  } catch (error) {
    console.error("Employee check-out error", error);

    return NextResponse.json(
      { message: "Gagal menyimpan presensi pulang." },
      { status: 500 },
    );
  }
}
