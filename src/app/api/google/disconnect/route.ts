import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { disconnectGoogle } from "@/lib/googleDrive";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await disconnectGoogle(session.userId);
  return NextResponse.json({ ok: true });
}
