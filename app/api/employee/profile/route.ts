import { NextResponse } from "next/server";
import { getCurrentEmployeeSession } from "@/lib/auth";
import { keepFullName } from "@/lib/employee-name";
import {
  EMPLOYEE_RELIGIONS,
  findInvalidDate,
  getEmployeeProfileByUserId,
  updateEmployeeProfile,
} from "@/lib/employees";
import { saveUploadedFile } from "@/lib/uploads";

function normalizeText(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export async function GET() {
  const session = await getCurrentEmployeeSession();
  if (!session) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  const employee = await getEmployeeProfileByUserId(session.userId);
  if (!employee) {
    return NextResponse.json({ message: "Data tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({ employee });
}

export async function PUT(request: Request) {
  const session = await getCurrentEmployeeSession();
  if (!session) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  try {
    const current = await getEmployeeProfileByUserId(session.userId);
    if (!current) {
      return NextResponse.json({ message: "Data tidak ditemukan." }, { status: 404 });
    }

    // Form hanya mengirim kolom yang diubah. Kolom lain memakai data yang tersimpan sekarang, jadi
    // halaman yang sudah lama terbuka tidak menimpa data yang baru diperbaiki HR.
    const formData = await request.formData();
    const changes = Object.fromEntries(formData.entries()) as Record<string, unknown>;
    const body: Record<string, unknown> = { ...current, ...changes };
    const ktpFile = formData.get("ktpFile");

    const name = normalizeText(body.name);
    if (!name) {
      return NextResponse.json({ message: "Nama wajib diisi." }, { status: 400 });
    }
    const badDate = findInvalidDate(changes);
    if (badDate) {
      return NextResponse.json({ message: badDate }, { status: 400 });
    }

    // Nomor kontak darurat / keluarga WAJIB diisi oleh karyawan.
    const emergencyContactPhone = normalizeText(body.emergencyContactPhone);
    if (!emergencyContactPhone) {
      return NextResponse.json(
        { message: "Nomor kontak darurat / keluarga yang bisa dihubungi wajib diisi." },
        { status: 400 },
      );
    }

    const gender: "laki-laki" | "perempuan" | null =
      body.gender === "laki-laki" || body.gender === "perempuan" ? body.gender : null;

    const religion = normalizeText(body.religion);
    if (
      religion &&
      religion !== current.religion &&
      !EMPLOYEE_RELIGIONS.includes(religion as (typeof EMPLOYEE_RELIGIONS)[number])
    ) {
      return NextResponse.json({ message: "Agama tidak valid." }, { status: 400 });
    }

    const ktpPhotoPath =
      ktpFile instanceof File && ktpFile.size > 0 ? await saveUploadedFile(ktpFile, "ktp") : current.ktpPhoto;

    await updateEmployeeProfile(session.userId, {
      name: keepFullName(name, current.name, current.email),
      gender,
      birthPlace: normalizeText(body.birthPlace),
      birthDate: normalizeText(body.birthDate),
      nik: normalizeText(body.nik),
      religion,
      phoneNumber: normalizeText(body.phoneNumber),
      addressKtp: normalizeText(body.addressKtp),
      addressCurrent: normalizeText(body.addressCurrent),
      ktpPhotoLink: ktpPhotoPath,
      bank: normalizeText(body.bank),
      accountNumber: normalizeText(body.accountNumber),
      emergencyContactName: normalizeText(body.emergencyContactName),
      emergencyContactPhone,
      emergencyContactRelation: normalizeText(body.emergencyContactRelation),
    });

    return NextResponse.json({ message: "Data diri berhasil diperbarui." });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      return NextResponse.json({ message: "NIK sudah terdaftar." }, { status: 409 });
    }

    console.error("Update profile error", error);
    return NextResponse.json({ message: "Gagal memperbarui data." }, { status: 500 });
  }
}
