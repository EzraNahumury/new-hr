import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function AttendanceMonthNav({ month, year, basePath }: { month: number; year: number; basePath: string }) {
  const prev = month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
  const next = month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year };
  const linkClass = "rounded-md border border-line p-2 text-ink-2 hover:bg-surface-2 hover:text-ink";
  return (
    <div className="flex items-center gap-1">
      <Link href={`${basePath}?month=${prev.month}&year=${prev.year}`} className={linkClass} aria-label="Bulan sebelumnya">
        <ChevronLeft className="h-4 w-4" />
      </Link>
      <span className="min-w-[160px] text-center text-sm font-medium text-ink">
        {MONTHS[month - 1]} {year}
      </span>
      <Link href={`${basePath}?month=${next.month}&year=${next.year}`} className={linkClass} aria-label="Bulan berikutnya">
        <ChevronRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
