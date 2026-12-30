import { getJadwalMasterData } from "@/features/jadwal/data";
import { JadwalMasterManager } from "@/features/jadwal/JadwalMasterManager";
import { requireSchedulerEmployee } from "@/lib/page-guards";

export const dynamic = "force-dynamic";

export default async function EmployeeJadwalMasterPage() {
  await requireSchedulerEmployee();
  const data = await getJadwalMasterData();
  return (
    <JadwalMasterManager
      key={data.periodStart}
      karyawanList={data.karyawanList}
      master={data.master}
      optionsByKaryawan={data.options}
      shiftLabels={data.shiftLabels}
      periodStart={data.periodStart}
      periodEnd={data.periodEnd}
      defaultRangeStart={data.defaultRangeStart}
    />
  );
}
