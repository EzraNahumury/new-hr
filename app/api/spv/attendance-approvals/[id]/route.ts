import { NextRequest, NextResponse } from "next/server";

import { readDecisionBody } from "@/lib/approval-decision";
import { parseApprovalSource, processAttendanceApproval } from "@/lib/attendance-approval";
import { getCurrentSpvSession } from "@/lib/auth";
import { getSpvTeamScope } from "@/lib/team-scope";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  const session = await getCurrentSpvSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await params;
  const input = await readDecisionBody(request);
  if (!input) {
    return NextResponse.json({ error: "Status approval tidak valid." }, { status: 400 });
  }

  const result = await processAttendanceApproval({
    source: parseApprovalSource(request.nextUrl.searchParams.get("source")),
    id: Number(id),
    approverUserId: session.id,
    viewer: { kind: "atasan", scope: await getSpvTeamScope(session.id) },
    ...input,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  return NextResponse.json({ success: true });
}
