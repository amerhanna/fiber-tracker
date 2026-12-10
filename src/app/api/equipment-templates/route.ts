import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipmentTemplates, equipmentTypes, portTypes } from "@/db/schema";
import {
  handleRouteError,
  requireApiSession,
} from "@/lib/api-helpers";

const templateSchema = z.object({
  name: z.string().trim().min(1).max(128),
  type: z.enum(equipmentTypes).default("other"),
  model: z.string().trim().max(128).optional().nullable(),
  addressable: z.boolean().default(false),
  notes: z.string().trim().max(2000).optional().nullable(),
  defaultPorts: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(64),
        portType: z.enum(portTypes).default("ethernet"),
        colorHex: z.string().trim().max(16).optional().nullable(),
      })
    )
    .min(1)
    .max(128),
});

export async function GET() {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const list = await db
    .select()
    .from(equipmentTemplates)
    .orderBy(asc(equipmentTemplates.name));

  return NextResponse.json({ templates: list });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = templateSchema.parse(await req.json());
    const [res] = await db.insert(equipmentTemplates).values({
      name: body.name,
      type: body.type,
      model: body.model || null,
      addressable: body.addressable,
      notes: body.notes || null,
      defaultPorts: body.defaultPorts,
    });
    const [created] = await db
      .select()
      .from(equipmentTemplates)
      .where(eq(equipmentTemplates.id, res.insertId));
    return NextResponse.json({ template: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
