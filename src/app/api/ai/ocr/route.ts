import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { extractReceipt, extractPayslip } from "@/lib/aiOcr";

export const dynamic = "force-dynamic";

// ~9 Mo décodés (base64 ~= 4/3 des octets d'origine) — largement suffisant pour une photo de
// reçu/bulletin compressée côté mobile, tout en bornant la taille du payload accepté.
const MAX_BASE64_LENGTH = 12_000_000;

/** OCR reçu de dépense / bulletin de salaire — extraction structurée à partir d'une photo. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { kind?: string; image?: string; mediaType?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const { kind, image, mediaType } = body;
  if (kind !== "receipt" && kind !== "payslip") return NextResponse.json({ error: "bad_kind" }, { status: 400 });
  if (!image || typeof image !== "string" || image.length > MAX_BASE64_LENGTH) return NextResponse.json({ error: "bad_image" }, { status: 400 });
  const type = typeof mediaType === "string" && mediaType.startsWith("image/") ? mediaType : "image/jpeg";

  const result = kind === "receipt" ? await extractReceipt(image, type) : await extractPayslip(image, type);
  return NextResponse.json(result);
}
