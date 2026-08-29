import { z } from "zod";
import { AuditAction } from "@prisma/client";
import type { NextRequest } from "next/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import {
  PASSKEY_REGISTRATION_CHALLENGE_COOKIE,
} from "@/lib/auth/constants";
import { getCurrentUserId } from "@/lib/auth/session";
import { clearChallengeCookie, readChallengeCookie } from "@/lib/auth/passkey-challenge";
import { verifyRegistration } from "@/lib/auth/webauthn";
import { fail, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  response: z.record(z.string(), z.unknown()),
});

export async function POST(request: NextRequest) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return fail("Unauthorized", 401);
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return fail("Invalid passkey payload", 400);
  }

  const challenge = readChallengeCookie(request, PASSKEY_REGISTRATION_CHALLENGE_COOKIE);
  if (!challenge) {
    return fail("Passkey challenge expired. Try again", 400);
  }

  let verification;
  try {
    verification = await verifyRegistration(
      parsed.data.response as unknown as RegistrationResponseJSON,
      challenge,
    );
  } catch {
    return failChallenge();
  }

  if (!verification.verified || !verification.registrationInfo) {
    return failChallenge();
  }

  const registrationInfo = verification.registrationInfo;
  const registrationResponse = parsed.data.response as {
    response?: { transports?: string[] };
  };
  const transports = registrationResponse.response?.transports ?? [];

  await prisma.passkeyCredential.create({
    data: {
      userId,
      credentialId: Buffer.from(registrationInfo.credential.id, "base64url"),
      publicKey: Buffer.from(registrationInfo.credential.publicKey),
      counter: registrationInfo.credential.counter,
      transports,
      deviceName: registrationInfo.credentialDeviceType,
    },
  });

  await prisma.auditLog.create({
    data: {
      userId,
      action: AuditAction.PASSKEY_REGISTERED,
      metadata: { deviceType: registrationInfo.credentialDeviceType },
    },
  });

  const response = ok({ verified: true });
  clearChallengeCookie(response, PASSKEY_REGISTRATION_CHALLENGE_COOKIE);
  return response;
}

function failChallenge(): ReturnType<typeof fail> {
  const response = fail("Passkey verification failed", 400);
  clearChallengeCookie(response, PASSKEY_REGISTRATION_CHALLENGE_COOKIE);
  return response;
}
