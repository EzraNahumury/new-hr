// Bentuk keputusan approve/reject yang sama untuk lembur, telat/pulang awal, dan jam freelance.
export type ApprovalDecision = "approved" | "rejected";
export type DecisionResult = { ok: true } | { ok: false; status: number; message: string };

// Baca body { statusApproval, catatanAtasan }. null = keputusan tidak valid.
export async function readDecisionBody(
  request: Request,
): Promise<{ decision: ApprovalDecision; note: string | null } | null> {
  const body = (await request.json().catch(() => null)) as {
    statusApproval?: unknown;
    catatanAtasan?: unknown;
  } | null;
  const decision = body?.statusApproval;
  if (decision !== "approved" && decision !== "rejected") return null;
  const note = typeof body?.catatanAtasan === "string" ? body.catatanAtasan.trim() : "";
  return { decision, note: note || null };
}
