import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getGoogleStatus } from "@/lib/googleDrive";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const status = await getGoogleStatus(session.userId);
  return NextResponse.json(status);
}
