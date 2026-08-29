import {
  PASSKEY_AUTHENTICATION_CHALLENGE_COOKIE,
} from "@/lib/auth/constants";
import { setChallengeCookie } from "@/lib/auth/passkey-challenge";
import { getAuthenticationOptions } from "@/lib/auth/webauthn";
import { ok } from "@/lib/api";

export async function POST() {
  const options = await getAuthenticationOptions();

  const response = ok(options);
  setChallengeCookie(response, PASSKEY_AUTHENTICATION_CHALLENGE_COOKIE, options.challenge);
  return response;
}
