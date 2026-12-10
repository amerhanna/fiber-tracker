import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { isAdminUsername } from "@/lib/user-rules";
import { UsersClient } from "@/components/UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const [currentUser] = await db
    .select({
      id: users.id,
      username: users.username,
    })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  if (!currentUser) {
    redirect("/login");
  }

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
      currentUserId={currentUser.id}
      isAdmin={isAdminUsername(currentUser.username)}
    />
  );
}
