import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFindUnique, mockCreate, mockUpsert, mockTransaction, mockHashPassword } = vi.hoisted(() => {
  return {
    mockFindUnique: vi.fn(),
    mockCreate: vi.fn(),
    mockUpsert: vi.fn(),
    mockTransaction: vi.fn(),
    mockHashPassword: vi.fn(),
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: mockFindUnique,
    },
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/auth/password", () => ({
  hashPassword: mockHashPassword,
}));

import { POST } from "./route";

const registerPayload = {
  email: "new@example.com",
  name: "New User",
  password: "password-123",
};

function postRequest(payload: unknown) {
  return new Request("http://localhost/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "Content-Type": "application/json" },
  });
}

describe("POST /api/auth/register", () => {
  beforeEach(() => {
    mockFindUnique.mockReset();
    mockCreate.mockReset();
    mockUpsert.mockReset();
    mockTransaction.mockReset();
    mockHashPassword.mockReset();
  });

  it("returns 400 for invalid payload", async () => {
    const request = postRequest({ email: "bad", name: "", password: "short" });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ ok: false, error: "Invalid registration payload" });
  });

  it("returns 409 when email already exists", async () => {
    mockFindUnique.mockResolvedValue({ id: "user-1" });

    const response = await POST(postRequest(registerPayload));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({ ok: false, error: "Email is already registered" });
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("creates a user with a managed person and returns public fields", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockHashPassword.mockResolvedValue("hashed-password");

    const createdUser = {
      id: "user-2",
      email: "new@example.com",
      name: "New User",
    };
    mockCreate.mockResolvedValue(createdUser);
    mockUpsert.mockResolvedValue({ id: "person-1" });
    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        user: { create: mockCreate },
        managedPerson: { upsert: mockUpsert },
      }),
    );

    const response = await POST(postRequest(registerPayload));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toEqual({
      ok: true,
      data: createdUser,
    });
    expect(mockHashPassword).toHaveBeenCalledWith("password-123");
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_name: { userId: "user-2", name: "New User" } },
      }),
    );
  });
});
