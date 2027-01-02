import { NextResponse } from "next/server";

import { getCurrentAdminSession } from "@/lib/auth";
import { setEmployeeNames } from "@/lib/employees";

// Mengisi nama lengkap beberapa karyawan sekaligus: { names: [{ id, name }] }.
export async function PUT(request: Request) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { names?: unknown } | null;
  const names = (Array.isArray(body?.names) ? body.names : [])
    .map((row: { id?: unknown; name?: unknown } | null) => ({
      id: Number(row?.id),
      name: typeof row?.name === "string" ? row.name.trim().replace(/\s+/g, " ") : "",
    }))
    .filter((row) => Number.isInteger(row.id) && row.id > 0 && row.name);

  if (names.length === 0) return NextResponse.json({ message: "Isi minimal satu nama." }, { status: 400 });
  if (names.some((row) => row.name.length > 150)) {
    return NextResponse.json({ message: "Nama terlalu panjang (maksimal 150 karakter)." }, { status: 400 });
  }

  try {
    await setEmployeeNames(names);
    return NextResponse.json({ message: `Nama ${names.length} karyawan tersimpan.` });
  } catch (error) {
    console.error("Set employee names error", error);
    return NextResponse.json({ message: "Gagal menyimpan nama." }, { status: 500 });
  }
}
