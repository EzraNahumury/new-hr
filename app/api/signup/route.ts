import { NextResponse } from "next/server";
import { parseLoginAccount, signupEmployee } from "@/lib/employees";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const account = parseLoginAccount(await request.json());
    if ("error" in account) {
      return NextResponse.json({ message: account.error }, { status: 400 });
    }

    await signupEmployee(account.email, account.password);

    return NextResponse.json(
      { message: "Pendaftaran berhasil! Silakan login untuk melengkapi data diri." },
      { status: 201 },
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      return NextResponse.json(
        { message: "Email sudah terdaftar." },
        { status: 409 },
      );
    }

    console.error("Signup error", error);
    const detail =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unknown";
    return NextResponse.json(
      { message: `Gagal memproses pendaftaran (${detail}).` },
      { status: 500 },
    );
  }
}
