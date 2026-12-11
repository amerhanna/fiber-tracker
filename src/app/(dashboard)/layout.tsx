import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { getSession } from "@/lib/auth";
import { loadAllScenariosSummary } from "@/lib/scenario-db";
import { isAdminUsername } from "@/lib/user-rules";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const [[user], scenariosList, activeScenarioId] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1),
    loadAllScenariosSummary(),
    getActiveScenarioId(),
  ]);

  if (!user) {
    redirect("/login");
  }

  return (
    <AppShell
      user={{
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        isAdmin: isAdminUsername(user.username),
      }}
      scenarios={scenariosList.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        additionCount: s.additionCount,
        removalCount: s.removalCount,
        conflictCount: s.conflictCount,
      }))}
      activeScenarioId={activeScenarioId}
    >
      {children}
    </AppShell>
  );
}
