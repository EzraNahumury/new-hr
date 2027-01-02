import { NextResponse } from "next/server";

import { getCurrentAdminSession } from "@/lib/auth";
import { chatWithHrAgent, HrAgentError, type HrAgentMessage } from "@/lib/hr-agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const HEARTBEAT_MS = 5_000;

export async function POST(request: Request) {
  const admin = await getCurrentAdminSession();
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { messages?: unknown } | null;
  const rawMessages = Array.isArray(body?.messages) ? body!.messages : [];

  const history: HrAgentMessage[] = rawMessages
    .filter(
      (m): m is HrAgentMessage =>
        !!m &&
        typeof m === "object" &&
        (("role" in m && (m.role === "user" || m.role === "assistant")) as boolean) &&
        "content" in m &&
        typeof (m as { content: unknown }).content === "string",
    )
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
    .slice(-20);

  if (history.length === 0 || history[history.length - 1].role !== "user") {
    return NextResponse.json({ message: "Pesan tidak valid." }, { status: 400 });
  }

  // Jawabannya bisa butuh lebih dari semenit, dan proxy hosting memutus koneksi yang diam terlalu lama.
  // Jadi spasi dikirim berkala sampai jawabannya ada; spasi di depan JSON tidak mengubah isinya. Statusnya
  // sudah terkirim 200 sejak awal, sehingga kegagalan disampaikan lewat `message` tanpa `reply`.
  const encoder = new TextEncoder();
  const closed = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        if (!closed.signal.aborted) controller.enqueue(encoder.encode(text));
      };
      send(" ");
      const heartbeat = setInterval(() => send(" "), HEARTBEAT_MS);
      const result = await answer(history, closed.signal);
      clearInterval(heartbeat);
      send(JSON.stringify(result));
      if (!closed.signal.aborted) controller.close();
    },
    // Halamannya ditutup: pertanyaannya tidak perlu diteruskan.
    cancel: () => closed.abort(),
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

async function answer(history: HrAgentMessage[], signal: AbortSignal): Promise<{ reply: string } | { message: string }> {
  try {
    return { reply: await chatWithHrAgent(history, signal) };
  } catch (error) {
    if (error instanceof HrAgentError) {
      console.error("HR Agent:", error.detail);
      return { message: error.message };
    }
    console.error("HR Agent error", error);
    return { message: "HR Agent gagal memproses pertanyaan ini. Coba lagi sebentar." };
  }
}
