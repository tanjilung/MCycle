import { z } from "zod";
import { AuditAction } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api";
import { hashPassword } from "@/lib/auth/password";
import { DEFAULT_CYCLE_DEFAULTS } from "@/lib/cycle/calculateCycle";

const registerSchema = z.object({
  email: z.email(),
  name: z.string().min(1).max(120),
  password: z.string().min(8).max(200),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);

  if (!parsed.success) {
    return fail("Invalid registration payload", 400);
  }

  const { email, name, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return fail("Email is already registered", 409);
  }

  const passwordHash = await hashPassword(password);

  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        email,
        name,
        passwordHash,
        auditLogs: {
          create: {
            action: AuditAction.REGISTER,
            metadata: { hasPassword: true },
          },
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
      },
    });

    // Create managed person (upsert avoids race conditions on composite unique [userId, name]).
    await tx.managedPerson.upsert({
      where: { userId_name: { userId: createdUser.id, name } },
      create: {
        userId: createdUser.id,
        name,
        cycleDefaults: {
          create: DEFAULT_CYCLE_DEFAULTS,
        },
      },
      update: {},
    });

    return createdUser;
  });

  return ok(user, { status: 201 });
}
