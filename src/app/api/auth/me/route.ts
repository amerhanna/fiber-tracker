import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/api-helpers";
import { isAdminUsername } from "@/lib/user-rules";

export async function GET() {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const { user } = current;
  return NextResponse.json({
    user: {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      isAdmin: isAdminUsername(user.username),
    },
  });
}
