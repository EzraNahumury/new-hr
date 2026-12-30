import { getJadwalGridData } from "@/features/jadwal/data";
import { JadwalGridManager } from "@/features/jadwal/JadwalGridManager";
import { requireSchedulerEmployee } from "@/lib/page-guards";

export const dynamic = "force-dynamic";

export default async function EmployeeJadwalPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  await requireSchedulerEmployee();
  const p = await searchParams;
  const data = await getJadwalGridData(Number(p.month), Number(p.year));
  return (
    <JadwalGridManager
      key={`${data.year}-${data.month}`}
      basePath="/employee/jadwal"
      year={data.year}
      month={data.month}
      dates={data.dates}
      karyawanList={data.karyawanList}
      initialJadwal={data.jadwal}
      optionsByKaryawan={data.options}
      shiftLabels={data.shiftLabels}
    />
  );
}
