import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetCurrentUserId,
  mockCreateSession,
  mockApplySessionCookie,
  mockGetRegistrationOptions,
  mockVerifyRegistration,
  mockGetAuthenticationOptions,
  mockVerifyAuthentication,
  mockPasskeyCreate,
  mockPasskeyFindUnique,
  mockPasskeyFindMany,
  mockPasskeyFindFirst,
  mockPasskeyDelete,
  mockPasskeyUpdate,
  mockUserFindUnique,
  mockAuditCreate,
} = vi.hoisted(() => {
  return {
    mockGetCurrentUserId: vi.fn(),
    mockCreateSession: vi.fn(),
    mockApplySessionCookie: vi.fn(),
    mockGetRegistrationOptions: vi.fn(),
    mockVerifyRegistration: vi.fn(),
    mockGetAuthenticationOptions: vi.fn(),
    mockVerifyAuthentication: vi.fn(),
    mockPasskeyCreate: vi.fn(),
    mockPasskeyFindUnique: vi.fn(),
    mockPasskeyFindMany: vi.fn(),
    mockPasskeyFindFirst: vi.fn(),
    mockPasskeyDelete: vi.fn(),
    mockPasskeyUpdate: vi.fn(),
    mockUserFindUnique: vi.fn(),
    mockAuditCreate: vi.fn(),
  };
});

vi.mock("@/lib/auth/session", () => ({
  getCurrentUserId: mockGetCurrentUserId,
  createSession: mockCreateSession,
  applySessionCookie: mockApplySessionCookie,
}));

vi.mock("@/lib/auth/webauthn", () => ({
  getRegistrationOptions: mockGetRegistrationOptions,
  verifyRegistration: mockVerifyRegistration,
  getAuthenticationOptions: mockGetAuthenticationOptions,
  verifyAuthentication: mockVerifyAuthentication,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    passkeyCredential: {
      create: mockPasskeyCreate,
      findUnique: mockPasskeyFindUnique,
      findMany: mockPasskeyFindMany,
      findFirst: mockPasskeyFindFirst,
      delete: mockPasskeyDelete,
      update: mockPasskeyUpdate,
    },
    user: {
      findUnique: mockUserFindUnique,
    },
    auditLog: {
      create: mockAuditCreate,
    },
  },
}));

import { POST as registerOptions } from "./register/options/route";
import { POST as registerVerify } from "./register/verify/route";
import { POST as loginOptions } from "./login/options/route";
import { POST as loginVerify } from "./login/verify/route";
import { GET as listPasskeys } from "./route";
import { DELETE as deletePasskey } from "./[id]/route";

const REGISTRATION_COOKIE = "mcycle_passkey_registration";
const AUTHENTICATION_COOKIE = "mcycle_passkey_authentication";

const credentialId = Buffer.from("test-credential").toString("base64url");

function postRequest(path: string, body: unknown, cookieName?: string, challenge?: string) {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookieName && challenge ? { cookie: `${cookieName}=${challenge}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("/api/auth/passkey", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateSession.mockResolvedValue("raw-token");
  });

  describe("register/options", () => {
    it("returns 401 when unauthenticated", async () => {
      mockGetCurrentUserId.mockResolvedValue(null);

      const response = await registerOptions();

      expect(response.status).toBe(401);
    });

    it("returns registration options and sets the challenge cookie", async () => {
      mockGetCurrentUserId.mockResolvedValue("user-1");
      mockUserFindUnique.mockResolvedValue({ id: "user-1", email: "user@example.com" });
      mockGetRegistrationOptions.mockResolvedValue({ challenge: "challenge-1" });

      const response = await registerOptions();
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ ok: true, data: { challenge: "challenge-1" } });
      expect(response.cookies.get(REGISTRATION_COOKIE)?.value).toBe("challenge-1");
      expect(mockGetRegistrationOptions).toHaveBeenCalledWith({
        id: "user-1",
        email: "user@example.com",
      });
    });
  });

  describe("register/verify", () => {
    it("returns 401 when unauthenticated", async () => {
      mockGetCurrentUserId.mockResolvedValue(null);

      const response = await registerVerify(postRequest("/api/auth/passkey/register/verify", {}));

      expect(response.status).toBe(401);
    });

    it("returns 400 when the challenge cookie is missing", async () => {
      mockGetCurrentUserId.mockResolvedValue("user-1");

      const response = await registerVerify(
        postRequest("/api/auth/passkey/register/verify", { response: {} }),
      );

      expect(response.status).toBe(400);
      expect(mockVerifyRegistration).not.toHaveBeenCalled();
    });

    it("returns 400 and clears the challenge when verification fails", async () => {
      mockGetCurrentUserId.mockResolvedValue("user-1");
      mockVerifyRegistration.mockResolvedValue({ verified: false });

      const response = await registerVerify(
        postRequest("/api/auth/passkey/register/verify", { response: {} }, REGISTRATION_COOKIE, "challenge-1"),
      );
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body).toEqual({ ok: false, error: "Passkey verification failed" });
      expect(response.cookies.get(REGISTRATION_COOKIE)?.value).toBe("");
      expect(mockPasskeyCreate).not.toHaveBeenCalled();
    });

    it("stores the credential and writes an audit log on success", async () => {
      mockGetCurrentUserId.mockResolvedValue("user-1");
      mockVerifyRegistration.mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: credentialId,
            publicKey: new Uint8Array([1, 2, 3]),
            counter: 0,
          },
          credentialDeviceType: "multiDevice",
        },
      });
      mockPasskeyCreate.mockResolvedValue({ id: "pk-1" });
      mockAuditCreate.mockResolvedValue({ id: "audit-1" });

      const response = await registerVerify(
        postRequest(
          "/api/auth/passkey/register/verify",
          { response: { response: { transports: ["internal"] } } },
          REGISTRATION_COOKIE,
          "challenge-1",
        ),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ ok: true, data: { verified: true } });
      expect(mockPasskeyCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "user-1",
          transports: ["internal"],
          deviceName: "multiDevice",
        }),
      });
      expect(mockAuditCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: "PASSKEY_REGISTERED" }),
      });
      expect(response.cookies.get(REGISTRATION_COOKIE)?.value).toBe("");
    });
  });

  describe("login/options", () => {
    it("returns authentication options and sets the challenge cookie", async () => {
      mockGetAuthenticationOptions.mockResolvedValue({ challenge: "challenge-2" });

      const response = await loginOptions();
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ ok: true, data: { challenge: "challenge-2" } });
      expect(response.cookies.get(AUTHENTICATION_COOKIE)?.value).toBe("challenge-2");
    });
  });

  describe("login/verify", () => {
    const storedPasskey = {
      id: "pk-1",
      userId: "user-1",
      credentialId: Buffer.from("test-credential"),
      publicKey: Buffer.from([1, 2, 3]),
      counter: 0,
      transports: null,
    };

    it("returns 400 when the challenge cookie is missing", async () => {
      const response = await loginVerify(postRequest("/api/auth/passkey/login/verify", {}));

      expect(response.status).toBe(400);
      expect(mockVerifyAuthentication).not.toHaveBeenCalled();
    });

    it("returns 401 for an unknown credential", async () => {
      mockPasskeyFindUnique.mockResolvedValue(null);

      const response = await loginVerify(
        postRequest(
          "/api/auth/passkey/login/verify",
          { response: { id: credentialId } },
          AUTHENTICATION_COOKIE,
          "challenge-2",
        ),
      );

      expect(response.status).toBe(401);
      expect(mockCreateSession).not.toHaveBeenCalled();
    });

    it("creates a session, updates the counter, and writes an audit log on success", async () => {
      mockPasskeyFindUnique.mockResolvedValue(storedPasskey);
      mockVerifyAuthentication.mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 5 },
      });
      mockPasskeyUpdate.mockResolvedValue(storedPasskey);
      mockAuditCreate.mockResolvedValue({ id: "audit-2" });

      const response = await loginVerify(
        postRequest(
          "/api/auth/passkey/login/verify",
          { response: { id: credentialId } },
          AUTHENTICATION_COOKIE,
          "challenge-2",
        ),
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ ok: true, data: { method: "passkey" } });
      expect(mockVerifyAuthentication).toHaveBeenCalledWith(
        expect.objectContaining({ id: credentialId }),
        "challenge-2",
        expect.objectContaining({ id: "pk-1" }),
      );
      expect(mockPasskeyUpdate).toHaveBeenCalledWith({
        where: { id: "pk-1" },
        data: { counter: 5, lastUsedAt: expect.any(Date) },
      });
      expect(mockCreateSession).toHaveBeenCalledWith("user-1");
      expect(mockApplySessionCookie).toHaveBeenCalledWith(response, "raw-token");
      expect(mockAuditCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: "LOGIN", userId: "user-1" }),
      });
      expect(response.cookies.get(AUTHENTICATION_COOKIE)?.value).toBe("");
    });
  });

  describe("list", () => {
    it("returns 401 when unauthenticated", async () => {
      mockGetCurrentUserId.mockResolvedValue(null);

      const response = await listPasskeys();

      expect(response.status).toBe(401);
    });

    it("returns the user's passkeys without credential material", async () => {
      mockGetCurrentUserId.mockResolvedValue("user-1");
      mockPasskeyFindMany.mockResolvedValue([
        { id: "pk-1", deviceName: "multiDevice", createdAt: "2026-08-29", lastUsedAt: null },
      ]);

      const response = await listPasskeys();
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.data[0]).not.toHaveProperty("credentialId");
      expect(body.data[0]).not.toHaveProperty("publicKey");
      expect(mockPasskeyFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: "user-1" } }),
      );
    });
  });

  describe("delete", () => {
    it("returns 404 when the passkey does not belong to the user", async () => {
      mockGetCurrentUserId.mockResolvedValue("user-1");
      mockPasskeyFindFirst.mockResolvedValue(null);

      const response = await deletePasskey(new Request("http://localhost/x"), {
        params: Promise.resolve({ id: "pk-9" }),
      });

      expect(response.status).toBe(404);
      expect(mockPasskeyDelete).not.toHaveBeenCalled();
    });

    it("deletes the passkey and writes an audit log", async () => {
      mockGetCurrentUserId.mockResolvedValue("user-1");
      mockPasskeyFindFirst.mockResolvedValue({ id: "pk-1", userId: "user-1" });
      mockPasskeyDelete.mockResolvedValue({ id: "pk-1" });
      mockAuditCreate.mockResolvedValue({ id: "audit-3" });

      const response = await deletePasskey(new Request("http://localhost/x"), {
        params: Promise.resolve({ id: "pk-1" }),
      });
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({ ok: true, data: { deleted: true } });
      expect(mockPasskeyDelete).toHaveBeenCalledWith({ where: { id: "pk-1" } });
      expect(mockAuditCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: "PASSKEY_REMOVED" }),
      });
    });
  });
});
