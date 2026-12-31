// Tahap approval lembur (aturan owner 29 Des 2026): atasan dulu, lalu CEO. CEO boleh memutuskan lebih
// dulu untuk staf mana pun (30 Des 2026).
// Murni tanpa DB supaya tombol di layar dan validasi di API memakai aturan yang sama.
export type OvertimeStage = "atasan" | "ceo" | "approved" | "rejected";

export type OvertimeStageInput = {
  status_approval: "pending" | "approved" | "rejected";
  approval_flow: "single" | "double";
  first_approval_status: "pending" | "approved" | "rejected" | null;
  // Pengajuan lama 1 tahap yang ditujukan ke atasan (bukan admin/CEO).
  single_to_atasan: number | boolean;
  // Atasan tujuan sudah tidak bisa memproses (resign / nonaktif / bukan atasan lagi).
  atasan_unavailable: number | boolean;
};

function waitsForAtasan(row: OvertimeStageInput) {
  if (row.approval_flow === "double") return row.first_approval_status !== "approved";
  // Data lama 1 tahap ke atasan: aturan baru tetap butuh CEO sesudahnya.
  return Boolean(row.single_to_atasan);
}

export function overtimeStage(row: OvertimeStageInput): OvertimeStage {
  if (row.status_approval !== "pending") return row.status_approval;
  return waitsForAtasan(row) ? "atasan" : "ceo";
}

// Atasan hanya memutuskan di tahapnya sendiri; setelah itu giliran CEO.
export function atasanCanDecide(row: OvertimeStageInput) {
  return overtimeStage(row) === "atasan";
}

// Gilirannya memang di CEO: atasan sudah setuju, dikirim langsung ke CEO, atau atasannya tidak ada.
export function isCeoTurn(row: OvertimeStageInput) {
  return row.status_approval === "pending" && (!waitsForAtasan(row) || Boolean(row.atasan_unavailable));
}

// Yang sudah ditolak atasan tidak bisa di-approve CEO. CEO boleh membalik keputusannya sendiri.
export function ceoCanApprove(row: OvertimeStageInput) {
  return row.status_approval !== "approved" && row.first_approval_status !== "rejected";
}

export function ceoCanReject(row: OvertimeStageInput) {
  return row.status_approval !== "rejected";
}
