import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetCurrentUserId, mockDefaultsFindFirst, mockPersonFindFirst, mockUpsert, mockAuditCreate } =
  vi.hoisted(() => {
    return {
      mockGetCurrentUserId: vi.fn(),
      mockDefaultsFindFirst: vi.fn(),
      mockPersonFindFirst: vi.fn(),
      mockUpsert: vi.fn(),
      mockAuditCreate: vi.fn(),
    };
  });

vi.mock("@/lib/auth/session", () => ({
  getCurrentUserId: mockGetCurrentUserId,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    cycleDefaults: {
      findFirst: mockDefaultsFindFirst,
      upsert: mockUpsert,
    },
    managedPerson: {
      findFirst: mockPersonFindFirst,
    },
    auditLog: {
      create: mockAuditCreate,
    },
  },
}));

import { GET, PATCH } from "./route";

const validDefaults = {
  cycleLengthDays: 30,
  menstruationDays: 5,
  ovulationDays: 2,
  lutealDays: 12,
};

function patchRequest(body: unknown) {
  return new Request("http://localhost/api/cycle-defaults", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

function getRequest(managedPersonId?: string) {
  const url = managedPersonId
    ? `http://localhost/api/cycle-defaults?managedPersonId=${managedPersonId}`
    : "http://localhost/api/cycle-defaults";
  return new Request(url);
}

describe("/api/cycle-defaults", () => {
  beforeEach(() => {
    mockGetCurrentUserId.mockReset();
    mockDefaultsFindFirst.mockReset();
    mockPersonFindFirst.mockReset();
    mockUpsert.mockReset();
    mockAuditCreate.mockReset();
  });

  it("GET returns 401 when user is not authenticated", async () => {
    mockGetCurrentUserId.mockResolvedValue(null);

    const response = await GET(getRequest("person-1"));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({ ok: false, error: "Unauthorized" });
  });

  it("GET returns 400 when managedPersonId is missing", async () => {
    mockGetCurrentUserId.mockResolvedValue("user-1");

    const response = await GET(getRequest());
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ ok: false, error: "managedPersonId is required" });
  });

  it("GET returns 404 when defaults do not exist for the person", async () => {
    mockGetCurrentUserId.mockResolvedValue("user-1");
    mockDefaultsFindFirst.mockResolvedValue(null);

    const response = await GET(getRequest("person-1"));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({ ok: false, error: "Defaults not found" });
    expect(mockDefaultsFindFirst).toHaveBeenCalledWith({
      where: { managedPersonId: "person-1", managedPerson: { userId: "user-1" } },
    });
  });

  it("GET returns defaults scoped to the authenticated user", async () => {
    mockGetCurrentUserId.mockResolvedValue("user-1");
    mockDefaultsFindFirst.mockResolvedValue({ ...validDefaults, managedPersonId: "person-1" });

    const response = await GET(getRequest("person-1"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      data: { ...validDefaults, managedPersonId: "person-1" },
    });
  });

  it("PATCH returns 401 when user is not authenticated", async () => {
    mockGetCurrentUserId.mockResolvedValue(null);

    const response = await PATCH(patchRequest({ managedPersonId: "person-1", ...validDefaults }));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({ ok: false, error: "Unauthorized" });
  });

  it("PATCH returns 400 when phase totals exceed cycle length", async () => {
    mockGetCurrentUserId.mockResolvedValue("user-1");

    const response = await PATCH(
      patchRequest({
        managedPersonId: "person-1",
        cycleLengthDays: 28,
        menstruationDays: 10,
        ovulationDays: 4,
        lutealDays: 14,
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ ok: false, error: "Phase durations exceed cycle length" });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("PATCH returns 404 when the person is not owned by the user", async () => {
    mockGetCurrentUserId.mockResolvedValue("user-1");
    mockPersonFindFirst.mockResolvedValue(null);

    const response = await PATCH(patchRequest({ managedPersonId: "person-1", ...validDefaults }));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({ ok: false, error: "Defaults not found" });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("PATCH upserts defaults and writes audit log", async () => {
    mockGetCurrentUserId.mockResolvedValue("user-1");
    mockPersonFindFirst.mockResolvedValue({ id: "person-1", userId: "user-1" });
    mockUpsert.mockResolvedValue({ ...validDefaults, managedPersonId: "person-1" });
    mockAuditCreate.mockResolvedValue({ id: "audit-1" });

    const response = await PATCH(patchRequest({ managedPersonId: "person-1", ...validDefaults }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      data: { ...validDefaults, managedPersonId: "person-1" },
    });

    expect(mockUpsert).toHaveBeenCalledWith({
      where: { managedPersonId: "person-1" },
      create: { managedPersonId: "person-1", ...validDefaults },
      update: validDefaults,
    });

    expect(mockAuditCreate).toHaveBeenCalledTimes(1);
  });
});
