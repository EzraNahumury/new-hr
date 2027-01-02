import { NextResponse } from "next/server";
import { getCurrentAdminSession } from "@/lib/auth";
import {
  deleteEmployee,
  EMPLOYEE_COST_ALLOCATIONS,
  EMPLOYEE_PLACEMENTS,
  EMPLOYEE_RELIGIONS,
  EMPLOYEE_WORK_STATUSES,
  findInvalidDate,
  getEmployeeById,
  updateEmployee,
} from "@/lib/employees";
import { subDivisionAfterEdit } from "@/lib/penjahit-roles";

function normalizeText(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function parseId(rawId: string) {
  const id = Number(rawId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// `changes` hanya berisi kolom yang diubah di form. Kolom lain memakai data yang tersimpan sekarang,
// jadi layar yang sudah lama terbuka tidak menimpa perubahan orang lain.
async function validatePayload(
  changes: Record<string, unknown>,
  current: NonNullable<Awaited<ReturnType<typeof getEmployeeById>>>,
) {
  const badDate = findInvalidDate(changes);
  if (badDate) {
    return { error: badDate };
  }

  const body: Record<string, unknown> = { ...current, ...changes };
  // Tanggal kontrak mengikuti tanggal masuk, dan tanggal selesainya mengikuti tanggal kontrak. Yang
  // tidak ikut dikirim dikosongkan dulu supaya dihitung ulang.
  const moved = (key: "firstJoinDate" | "contractDate") =>
    key in changes && normalizeText(changes[key]) !== current[key];
  if (moved("firstJoinDate") && !("contractDate" in changes)) body.contractDate = null;
  if ((moved("firstJoinDate") || moved("contractDate")) && !("contractEndDate" in changes)) {
    body.contractEndDate = null;
  }

  const nip = normalizeText(body.nip);
  const name = normalizeText(body.name);
  const unit = normalizeText(body.unit);
  const role = normalizeText(body.role);
  const subDivision = normalizeText(body.subDivision);
  const placement = normalizeText(body.placement);
  const extraPlacements = Array.isArray(body.extraPlacements)
    ? (body.extraPlacements as unknown[]).map((v) => normalizeText(v)).filter((v): v is string => v !== null)
    : [];
  const extraEmploymentStatuses = Array.isArray(body.extraEmploymentStatuses)
    ? (body.extraEmploymentStatuses as unknown[]).map((v) => normalizeText(v)).filter((v): v is string => v !== null)
    : [];
  const division = normalizeText(body.division);
  const department = normalizeText(body.department);
  const grup = normalizeText(body.grup);
  const costAllocation = normalizeText(body.costAllocation) ?? "tidak keduanya";
  const gender: "laki-laki" | "perempuan" | null =
    body.gender === "laki-laki" || body.gender === "perempuan" ? body.gender : null;
  const employmentStatus = body.employmentStatus;
  const dataStatus = body.dataStatus;
  const firstJoinDate = normalizeText(body.firstJoinDate);
  const penjahitPayrollType: "mingguan" | "bulanan" | null =
    body.penjahitPayrollType === "mingguan" || body.penjahitPayrollType === "bulanan" ? body.penjahitPayrollType : null;

  if (!name) {
    return { error: "Nama wajib diisi." };
  }

  // Validasi 5 kategori terhadap MASTER (DB), SAMA dengan route create — bukan konstanta
  // hardcoded. Dulu update pakai konstanta sehingga nilai baru dari menu Master (mis.
  // "HRD INTERN") diterima saat create tapi DITOLAK saat edit.
  const { getMasterLookupOptions } = await import("@/lib/master-lookup");
  const master = await getMasterLookupOptions();
  // Nilai lama yang tidak ada lagi di daftar boleh tetap dipakai selama tidak diubah. Dulu satu nama
  // divisi lama membuat seluruh data karyawannya tidak bisa disimpan.
  const allowed = (options: readonly (string | { value: string })[], value: string | null, now: string | null) =>
    !value ||
    value === normalizeText(now) ||
    options.some((o) => (typeof o === "string" ? o : o.value) === value);
  if (!allowed(master.units, unit, current.unit)) {
    return { error: "Unit tidak valid." };
  }
  if (!allowed(master.roles, role, current.role)) {
    return { error: "Jabatan tidak valid." };
  }
  if (!allowed(master.departments, department, current.department)) {
    return { error: "Departemen tidak valid." };
  }
  if (!allowed(master.grups, grup, current.grup)) {
    return { error: "Grup tidak valid." };
  }
  if (!allowed(master.divisions, division, current.division)) {
    return { error: "Divisi tidak valid." };
  }
  if (!allowed(master.subDivisions, subDivision, current.subDivision)) {
    return { error: "Sub divisi tidak valid." };
  }
  if (!allowed(EMPLOYEE_PLACEMENTS, placement, current.placement)) {
    return { error: "Penempatan tidak valid." };
  }

  for (const ep of extraPlacements) {
    if (!allowed(EMPLOYEE_PLACEMENTS, ep, null) && !current.extraPlacements.includes(ep)) {
      return { error: `Penempatan tambahan "${ep}" tidak valid.` };
    }
  }

  if (!allowed(EMPLOYEE_COST_ALLOCATIONS, costAllocation, current.costAllocation)) {
    return { error: "Pembebanan tidak valid." };
  }

  const religion = normalizeText(body.religion);
  if (!allowed(EMPLOYEE_RELIGIONS, religion, current.religion)) {
    return { error: "Agama tidak valid." };
  }

  if (!allowed(EMPLOYEE_WORK_STATUSES, normalizeText(employmentStatus), current.employmentStatus)) {
    return { error: "Status kepegawaian tidak valid." };
  }

  for (const es of extraEmploymentStatuses) {
    if (!allowed(EMPLOYEE_WORK_STATUSES, es, null) && !current.extraEmploymentStatuses.includes(es)) {
      return { error: `Status kepegawaian tambahan "${es}" tidak valid.` };
    }
  }

  if (dataStatus && !["aktif", "nonaktif"].includes(String(dataStatus))) {
    return { error: "Status data tidak valid." };
  }

  return {
    payload: {
      name,
      nip: nip ?? "",
      email: current.email,
      password: null,
      unit,
      role: role ?? "",
      // Sub divisi tidak ada di form. Kalau ditulis null, setiap Simpan membuat penjahit hilang dari
      // Summary Payroll Penjahit.
      subDivision:
        "penjahitPayrollType" in changes && !("subDivision" in changes)
          ? subDivisionAfterEdit(current, penjahitPayrollType)
          : subDivision,
      placement,
      extraPlacements,
      extraEmploymentStatuses,
      grup,
      emergencyContactName: normalizeText(body.emergencyContactName),
      emergencyContactPhone: normalizeText(body.emergencyContactPhone),
      emergencyContactRelation: normalizeText(body.emergencyContactRelation),
      division: division ?? "",
      department: department ?? "",
      recapGroup: current.recapGroup,
      costAllocation,
      bank: normalizeText(body.bank),
      accountNumber: normalizeText(body.accountNumber),
      gender,
      birthPlace: normalizeText(body.birthPlace),
      birthDate: normalizeText(body.birthDate),
      nik: normalizeText(body.nik),
      religion,
      addressKtp: normalizeText(body.addressKtp),
      addressCurrent: normalizeText(body.addressCurrent),
      phoneNumber: normalizeText(body.phoneNumber),
      ktpPhoto: normalizeText(body.ktpPhoto) ?? current.ktpPhoto,
      // Pilihan yang dikosongkan ("") tidak mengubah status yang tersimpan.
      employmentStatus: (normalizeText(employmentStatus) as typeof current.employmentStatus | null) ?? current.employmentStatus,
      workStatus: (normalizeText(body.workStatus) as typeof current.workStatus | null) ?? current.workStatus,
      dataStatus: (normalizeText(dataStatus) as typeof current.dataStatus | null) ?? current.dataStatus,
      firstJoinDate,
      contractDate: normalizeText(body.contractDate),
      contractEndDate: normalizeText(body.contractEndDate),
      annualRaise: Number(body.annualRaise ?? 0) || 0,
      userActive: body.userActive === false ? false : true,
      penjahitPayrollType,
      penjahitWeeklyRate: Number(body.penjahitWeeklyRate ?? 0) > 0 ? Math.round(Number(body.penjahitWeeklyRate)) : null,
      csType: (["selling", "order", "grosir", "marketplace"] as const).includes(
        body.csType as "selling" | "order" | "grosir" | "marketplace",
      )
        ? (body.csType as "selling" | "order" | "grosir" | "marketplace")
        : null,
      bonusGroup: (["ava", "ayres", "operasional"] as const).includes(
        body.bonusGroup as "ava" | "ayres" | "operasional",
      )
        ? (body.bonusGroup as "ava" | "ayres" | "operasional")
        : null,
      cutiHamil: body.cutiHamil === true,
      cutiHamilMulai: normalizeText(body.cutiHamilMulai),
      freelanceTipePayroll: (["jam", "pengerjaan", "custom_pengerjaan", "harian"] as const).includes(
        body.freelanceTipePayroll as "jam" | "pengerjaan" | "custom_pengerjaan" | "harian",
      )
        ? (body.freelanceTipePayroll as "jam" | "pengerjaan" | "custom_pengerjaan" | "harian")
        : null,
      isShift: body.isShift === true,
    },
  };
}

function isDuplicateEntryError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ER_DUP_ENTRY"
  );
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const admin = await getCurrentAdminSession();

  if (!admin) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  const params = await context.params;
  const id = parseId(params.id);

  if (!id) {
    return NextResponse.json({ message: "ID karyawan tidak valid." }, { status: 400 });
  }

  try {
    const current = await getEmployeeById(id);

    if (!current) {
      return NextResponse.json(
        { message: "Data karyawan tidak ditemukan." },
        { status: 404 },
      );
    }

    const changes = (await request.json()) as Record<string, unknown>;
    const result = await validatePayload(changes, current);

    if ("error" in result) {
      return NextResponse.json({ message: result.error }, { status: 400 });
    }

    const employee = await updateEmployee(id, result.payload);

    return NextResponse.json({
      message: "Data karyawan berhasil diperbarui.",
      employee,
    });
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      return NextResponse.json(
        { message: "Kode karyawan atau email sudah digunakan." },
        { status: 409 },
      );
    }

    console.error("Update employee error", error);

    return NextResponse.json(
      { message: "Gagal memperbarui data karyawan." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const admin = await getCurrentAdminSession();

  if (!admin) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  const params = await context.params;
  const id = parseId(params.id);

  if (!id) {
    return NextResponse.json({ message: "ID karyawan tidak valid." }, { status: 400 });
  }

  try {
    const deleted = await deleteEmployee(id);

    if (!deleted) {
      return NextResponse.json(
        { message: "Data karyawan tidak ditemukan." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      message: "Data karyawan berhasil dihapus.",
    });
  } catch (error) {
    console.error("Delete employee error", error);

    return NextResponse.json(
      { message: "Data karyawan gagal dihapus. Pastikan belum dipakai di modul lain." },
      { status: 500 },
    );
  }
}
