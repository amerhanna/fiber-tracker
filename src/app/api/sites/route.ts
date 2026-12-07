import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { sites } from "@/db/schema";
import {
  handleRouteError,
  requireApiSession,
} from "@/lib/api-helpers";
import { loadNetworkOverview } from "@/lib/topology-db";

const createSiteSchema = z.object({
  name: z.string().trim().min(1).max(128),
  address: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET() {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const overview = await loadNetworkOverview();
  return NextResponse.json(overview);
}

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createSiteSchema.parse(await req.json());
    const [res] = await db.insert(sites).values({
      name: body.name,
      address: body.address || null,
      notes: body.notes || null,
    });
    const [site] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, res.insertId));
    return NextResponse.json({ site }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
