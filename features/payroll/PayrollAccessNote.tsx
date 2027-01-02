import Link from "next/link";
import type { PayrollAccess } from "@/lib/payroll-access";

// Keterangan di halaman payroll untuk admin yang tidak boleh mengisi.
export function PayrollAccessNote({ access }: { access: PayrollAccess }) {
  if (access.canEdit) return null;
  return (
    <p className="rounded-lg border border-line bg-surface-2/60 px-4 py-3 text-[13px] leading-5 text-ink-2">
      Akun ini hanya bisa melihat.{" "}
      {access.editorNames.length > 0 ? (
        <>Yang boleh mengisi payroll: <span className="font-medium text-ink">{access.editorNames.join(", ")}</span>. </>
      ) : null}
      Daftarnya diatur di{" "}
      <Link href="/admin/master/akun-payroll" className="font-medium text-primary underline-offset-4 hover:underline">
        Akun Payroll
      </Link>
      .
    </p>
  );
}
