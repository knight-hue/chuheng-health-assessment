import type { AssessmentState } from "@/domain/contracts";
import { prisma } from "@/server/db";
import {
  findValidSession,
  generateSessionToken,
  hashSessionToken,
  sessionExpiry,
} from "@/server/auth";
import { toAssessmentState } from "@/server/presenters";
import { findCurrentAssessment } from "@/server/services/assessment";

export type SessionStartResult = {
  session: { id: string; expiresAt: string };
  assessment: AssessmentState;
  rawToken?: string;
  isNew: boolean;
};

export async function startOrResumeSession(
  existingToken?: string,
): Promise<SessionStartResult> {
  if (existingToken) {
    const existing = await findValidSession(existingToken);
    if (existing) {
      let assessment = await findCurrentAssessment(existing.user.id);
      if (!assessment) {
        assessment = await prisma.assessment.create({
          data: { userId: existing.user.id },
        });
      }
      return {
        session: {
          id: existing.session.id,
          expiresAt: existing.session.expiresAt.toISOString(),
        },
        assessment: toAssessmentState(assessment),
        isNew: false,
      };
    }
  }

  const now = new Date();
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = sessionExpiry(now);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: {} });
    const session = await tx.authSession.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });
    const assessment = await tx.assessment.create({
      data: { userId: user.id },
    });
    return { session, assessment };
  });

  return {
    session: {
      id: created.session.id,
      expiresAt: expiresAt.toISOString(),
    },
    assessment: toAssessmentState(created.assessment),
    rawToken: token,
    isNew: true,
  };
}
