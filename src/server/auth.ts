import { createHash, randomBytes } from "node:crypto";
import type { AuthSession, User } from "@prisma/client";
import type { NextRequest } from "next/server";

import { AppError } from "@/domain/errors";
import { prisma } from "./db";

export const SESSION_COOKIE = "ch_session";
export const SESSION_TTL_DAYS = 90;
export const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

export type SessionAuth = {
  session: AuthSession;
  user: User;
};

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function sessionExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + SESSION_TTL_MS);
}

export async function findValidSession(
  token: string,
  now: Date = new Date(),
): Promise<SessionAuth | null> {
  if (!token || token.length < 20) return null;
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt.getTime() <= now.getTime()) return null;
  return { session, user: session.user };
}

export async function authenticateRequest(
  request: NextRequest,
): Promise<SessionAuth> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const auth = token ? await findValidSession(token) : null;
  if (!auth) {
    throw new AppError(401, "UNAUTHENTICATED", "请先开始测评以建立会话");
  }
  return auth;
}

export function sessionCookieOptions(expiresAt: Date) {
  const secure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === "true"
      : process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}
