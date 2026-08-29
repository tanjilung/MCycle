import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { PASSKEY_CHALLENGE_MAX_AGE_SECONDS } from "@/lib/auth/constants";

const secure = process.env.NODE_ENV === "production";
const cookieBase = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure,
  path: "/api/auth/passkey",
};

export function setChallengeCookie(response: NextResponse, name: string, challenge: string): void {
  response.cookies.set(name, challenge, {
    ...cookieBase,
    maxAge: PASSKEY_CHALLENGE_MAX_AGE_SECONDS,
  });
}

export function readChallengeCookie(request: NextRequest, name: string): string | null {
  return request.cookies.get(name)?.value ?? null;
}

export function clearChallengeCookie(response: NextResponse, name: string): void {
  response.cookies.set(name, "", { ...cookieBase, maxAge: 0 });
}
