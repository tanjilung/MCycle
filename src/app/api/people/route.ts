import { z } from "zod";
import { fail, ok } from "@/lib/api";
import { getCurrentUserId } from "@/lib/auth/session";
import { DEFAULT_CYCLE_DEFAULTS } from "@/lib/cycle/calculateCycle";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return fail("Unauthorized", 401);

  const people = await prisma.managedPerson.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });

  return ok(people);
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return fail("Unauthorized", 401);

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return fail("Name is required", 400);
  }

  try {
    const person = await prisma.managedPerson.create({
      data: {
        userId,
        name: parsed.data.name,
        cycleDefaults: {
          create: DEFAULT_CYCLE_DEFAULTS,
        },
      },
    });
    return ok(person, { status: 201 });
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === "P2002") {
      return fail("A person with this name already exists", 409);
    }
    throw err;
  }
}
