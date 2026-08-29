import {
  PASSKEY_REGISTRATION_CHALLENGE_COOKIE,
} from "@/lib/auth/constants";
import { getCurrentUserId } from "@/lib/auth/session";
import { setChallengeCookie } from "@/lib/auth/passkey-challenge";
import { getRegistrationOptions } from "@/lib/auth/webauthn";
import { fail, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function POST() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return fail("Unauthorized", 401);
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
  if (!user) {
    return fail("Unauthorized", 401);
  }

  const options = await getRegistrationOptions(user);

  const response = ok(options);
  setChallengeCookie(response, PASSKEY_REGISTRATION_CHALLENGE_COOKIE, options.challenge);
  return response;
}
