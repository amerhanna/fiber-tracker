import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { splices } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid splice id", 400);

  try {
    await db.delete(splices).where(eq(splices.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
