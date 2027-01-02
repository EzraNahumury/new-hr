import { NextResponse } from "next/server";
import { RowDataPacket } from "mysql2";
import { pool } from "@/lib/db";
import { getCurrentEmployeeSession } from "@/lib/auth";
import { resolveApproverFor } from "@/lib/approvers";
import { formatMinutes } from "@/lib/format";
import { saveAttendancePhoto } from "@/lib/attendance";
import { checkGeofence, MAX_GEOFENCE_RADIUS_METERS } from "@/lib/geofence";
import { freelanceCheckOut, getOpenFreelanceSession } from "@/lib/attendance-freelance";

type EmployeeRow = RowDataPacket & {
  id: number;
  penempatan: string | null;
  penempatan_extra: string | null;
  jabatan: string | null;
  divisi: string | null;
  departemen: string | null;
  unit: string | null;
};

export async function POST(request: Request) {
  try {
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
      return NextResponse.json({ message: "Selfie dan lokasi wajib dikirim." }, { status: 400 });
    }

    const [employeeRows] = await pool.query<EmployeeRow[]>(
      "SELECT id, penempatan, penempatan_extra, jabatan, divisi, departemen, unit FROM karyawan WHERE user_id = ? LIMIT 1",
      [session.userId],
    );
    const employee = employeeRows[0];
    if (!employee) {
      return NextResponse.json({ message: "Data karyawan tidak ditemukan." }, { status: 404 });
    }

    const open = await getOpenFreelanceSession(employee.id);
    if (!open) {
      return NextResponse.json(
        { message: "Tidak ada sesi freelance yang terbuka. Absen masuk freelance dulu." },
        { status: 409 },
      );
    }

    // Pekerjaan yang dikerjakan wajib dicatat (boleh sudah diisi saat absen masuk), lalu jamnya
    // menunggu persetujuan atasan sebelum dibayar.
    const pekerjaan = (body.keterangan?.trim() || open.pekerjaan?.trim() || "").slice(0, 500);
    if (!pekerjaan) {
      return NextResponse.json(
        { message: "Isi dulu pekerjaan yang kamu kerjakan. Kalau kolomnya belum muncul, muat ulang halaman." },
        { status: 400 },
      );
    }
    const approver = await resolveApproverFor(
      { ...employee, userId: session.userId },
      body.assignedApproverUserId ?? null,
    );
    if (!approver.ok) {
      return NextResponse.json({ message: approver.error }, { status: 400 });
    }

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

    const photoPath = await saveAttendancePhoto(body.photoDataUrl, employee.id, "out");

    const totalMenit = await freelanceCheckOut({
      sessionId: open.id,
      fotoPulang: photoPath,
      latitude: body.latitude,
      longitude: body.longitude,
      pekerjaan,
      assignedApproverUserId: approver.userId,
    });
    if (totalMenit === null) {
      return NextResponse.json(
        { message: "Sesi freelance ini sudah ditutup. Muat ulang halaman." },
        { status: 409 },
      );
    }

    return NextResponse.json({
      message: `Presensi pulang freelance tersimpan. Durasi ${formatMinutes(totalMenit)}, dihitung setelah disetujui atasan.`,
    });
  } catch (error) {
    console.error("Freelance check-out error", error);
    return NextResponse.json({ message: "Gagal menyimpan presensi pulang freelance." }, { status: 500 });
  }
}
