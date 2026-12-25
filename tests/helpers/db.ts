import { prisma } from "@/server/db";

export async function resetDatabase(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "payments", "subscriptions", "assessment_results", "assessments", "auth_sessions", "users" RESTART IDENTITY CASCADE',
  );
}
