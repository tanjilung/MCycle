import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
  VerifiedAuthenticationResponse,
  VerifiedRegistrationResponse,
} from "@simplewebauthn/server";
import {
  DEFAULT_RP_ID,
  DEFAULT_RP_ORIGIN,
} from "@/lib/auth/constants";
import { prisma } from "@/lib/prisma";

export type StoredPasskey = {
  id: string;
  credentialId: Uint8Array;
  publicKey: Uint8Array<ArrayBuffer>;
  counter: number;
  transports: AuthenticatorTransportFuture[] | null;
};

function toBase64URL(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export async function getRegistrationOptions(user: {
  id: string;
  email: string;
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const existing = await prisma.passkeyCredential.findMany({
    where: { userId: user.id },
    select: { credentialId: true },
  });

  return generateRegistrationOptions({
    rpName: "MCycle",
    rpID: DEFAULT_RP_ID,
    userName: user.email,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    excludeCredentials: existing.map((credential) => ({
      id: toBase64URL(new Uint8Array(credential.credentialId)),
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });
}

export async function verifyRegistration(
  registrationResponse: RegistrationResponseJSON,
  expectedChallenge: string,
): Promise<VerifiedRegistrationResponse> {
  return verifyRegistrationResponse({
    response: registrationResponse,
    expectedChallenge,
    expectedOrigin: DEFAULT_RP_ORIGIN,
    expectedRPID: DEFAULT_RP_ID,
    requireUserVerification: true,
  });
}

export async function getAuthenticationOptions(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  // Discoverable credentials: the authenticator proposes the credential,
  // so no allowCredentials list is sent and no account email is required.
  return generateAuthenticationOptions({
    rpID: DEFAULT_RP_ID,
    userVerification: "preferred",
  });
}

export async function verifyAuthentication(
  authenticationResponse: AuthenticationResponseJSON,
  expectedChallenge: string,
  credential: StoredPasskey,
): Promise<VerifiedAuthenticationResponse> {
  return verifyAuthenticationResponse({
    response: authenticationResponse,
    expectedChallenge,
    expectedOrigin: DEFAULT_RP_ORIGIN,
    expectedRPID: DEFAULT_RP_ID,
    credential: {
      id: toBase64URL(credential.credentialId),
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports ?? undefined,
    },
    requireUserVerification: true,
  });
}
