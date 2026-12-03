import { NextResponse } from "next/server";
import { RowDataPacket } from "mysql2";
import { pool } from "@/lib/db";
import { getCurrentEmployeeSession } from "@/lib/auth";
import { saveAttendancePhoto } from "@/lib/attendance";
import { checkGeofence, MAX_GEOFENCE_RADIUS_METERS } from "@/lib/geofence";
import {
  freelanceCheckIn,
  getOpenFreelanceSession,
  hasOpenRegularSession,
} from "@/lib/attendance-freelance";

type EmployeeRow = RowDataPacket & {
  id: number;
  penempatan: string | null;
  penempatan_extra: string | null;
  status_kepegawaian: string | null;
  status_kepegawaian_extra: string | null;
};

function hasFreelanceStatus(e: EmployeeRow): boolean {
  const all = [e.status_kepegawaian, ...((e.status_kepegawaian_extra ?? "").split(","))]
    .map((s) => (s ?? "").trim().toLowerCase())
    .filter(Boolean);
  return all.includes("freelance");
}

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
    };

    if (!body.photoDataUrl || typeof body.latitude !== "number" || typeof body.longitude !== "number") {
      return NextResponse.json({ message: "Selfie dan lokasi wajib dikirim." }, { status: 400 });
    }

    const [employeeRows] = await pool.query<EmployeeRow[]>(
      "SELECT id, penempatan, penempatan_extra, status_kepegawaian, status_kepegawaian_extra FROM karyawan WHERE user_id = ? LIMIT 1",
      [session.userId],
    );
    const employee = employeeRows[0];
    if (!employee) {
      return NextResponse.json({ message: "Data karyawan tidak ditemukan." }, { status: 404 });
    }
    if (!hasFreelanceStatus(employee)) {
      return NextResponse.json(
        { message: "Akun ini tidak terdaftar sebagai freelance. Hubungi admin." },
        { status: 403 },
      );
    }

    // Aturan: wajib absen pulang dulu sebelum absen masuk di role lain.
    if (await hasOpenRegularSession(employee.id)) {
      return NextResponse.json(
        { message: "Kamu masih absen masuk reguler hari ini. Absen pulang reguler dulu sebelum absen freelance." },
        { status: 409 },
      );
    }
    if (await getOpenFreelanceSession(employee.id)) {
      return NextResponse.json(
        { message: "Masih ada sesi freelance yang belum absen pulang. Absen pulang dulu." },
        { status: 409 },
      );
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

    const photoPath = await saveAttendancePhoto(body.photoDataUrl, employee.id, "in");

    await freelanceCheckIn({
      employeeId: employee.id,
      fotoMasuk: photoPath,
      latitude: body.latitude,
      longitude: body.longitude,
      keterangan: body.keterangan?.trim() || null,
    });

    return NextResponse.json({ message: "Presensi masuk freelance berhasil disimpan." });
  } catch (error) {
    console.error("Freelance check-in error", error);
    return NextResponse.json({ message: "Gagal menyimpan presensi freelance." }, { status: 500 });
  }
}
