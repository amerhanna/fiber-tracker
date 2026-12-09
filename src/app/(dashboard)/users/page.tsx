import { asc } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { UsersClient } from "@/components/UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await getSession();
  const list = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
    })
    .from(users)
    .orderBy(asc(users.username));

  return (
    <UsersClient
      initialUsers={list}
      currentUserId={session?.userId ?? -1}
    />
  );
}
