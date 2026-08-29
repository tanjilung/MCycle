import { z } from "zod";
import { AuditAction } from "@prisma/client";
import type { NextRequest } from "next/server";
import type { AuthenticationResponseJSON, AuthenticatorTransportFuture } from "@simplewebauthn/server";
import {
  PASSKEY_AUTHENTICATION_CHALLENGE_COOKIE,
} from "@/lib/auth/constants";
import { applySessionCookie, createSession } from "@/lib/auth/session";
import { clearChallengeCookie, readChallengeCookie } from "@/lib/auth/passkey-challenge";
import { verifyAuthentication } from "@/lib/auth/webauthn";
import { fail, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  response: z.record(z.string(), z.unknown()),
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return fail("Invalid passkey payload", 400);
  }

  const challenge = readChallengeCookie(request, PASSKEY_AUTHENTICATION_CHALLENGE_COOKIE);
  if (!challenge) {
    return fail("Passkey challenge expired. Try again", 400);
  }

  const assertion = parsed.data.response as unknown as AuthenticationResponseJSON;
  if (!assertion?.id) {
    return failAuthentication();
  }

  const record = await prisma.passkeyCredential.findUnique({
    where: { credentialId: Buffer.from(assertion.id, "base64url") },
  });
  if (!record) {
    return failAuthentication();
  }

  let verification;
  try {
    verification = await verifyAuthentication(
      assertion,
      challenge,
      {
        id: record.id,
        credentialId: new Uint8Array(record.credentialId),
        publicKey: new Uint8Array(record.publicKey),
        counter: record.counter,
        transports: (record.transports as AuthenticatorTransportFuture[] | null) ?? null,
      },
    );
  } catch {
    return failAuthentication();
  }

  if (!verification.verified) {
    return failAuthentication();
  }

  await prisma.passkeyCredential.update({
    where: { id: record.id },
    data: {
      counter: verification.authenticationInfo.newCounter,
      lastUsedAt: new Date(),
    },
  });

  const token = await createSession(record.userId);

  await prisma.auditLog.create({
    data: {
      userId: record.userId,
      action: AuditAction.LOGIN,
      metadata: { method: "passkey" },
    },
  });

  const response = ok({ method: "passkey" });
  applySessionCookie(response, token);
  clearChallengeCookie(response, PASSKEY_AUTHENTICATION_CHALLENGE_COOKIE);
  return response;
}

function failAuthentication(): ReturnType<typeof fail> {
  const response = fail("Passkey verification failed", 401);
  clearChallengeCookie(response, PASSKEY_AUTHENTICATION_CHALLENGE_COOKIE);
  return response;
}
