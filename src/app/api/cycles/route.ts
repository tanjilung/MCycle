import { endOfMonth, format, parse, startOfMonth } from "date-fns";
import { z } from "zod";
import { AuditAction } from "@prisma/client";
import { fail, ok } from "@/lib/api";
import { getCurrentUserId } from "@/lib/auth/session";
import { calculateCyclePrediction } from "@/lib/cycle/calculateCycle";
import { parseDateInput } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  managedPersonId: z.string().min(1),
  menstruationStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(2000).optional(),
});

function getMonthRange(monthQuery?: string | null) {
  const month = monthQuery && /^\d{4}-\d{2}$/.test(monthQuery)
    ? parse(monthQuery, "yyyy-MM", new Date())
    : new Date();

  return {
    month: format(month, "yyyy-MM"),
    start: startOfMonth(month),
    end: endOfMonth(month),
  };
}

export async function GET(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return fail("Unauthorized", 401);
  }

  const { searchParams } = new URL(request.url);
  const managedPersonId = searchParams.get("managedPersonId");
  const { month } = getMonthRange(searchParams.get("month"));

  if (!managedPersonId) {
    return fail("managedPersonId is required", 400);
  }

  const cycles = await prisma.cycleInstance.findMany({
    where: {
      managedPersonId,
      managedPerson: { userId },
    },
    include: {
      phases: true,
    },
    orderBy: {
      menstruationStartDate: "desc",
    },
  });

  const latest = cycles[0];
  const defaults = await prisma.cycleDefaults.findUnique({ where: { managedPersonId } });

  let prediction: { nextOvulation: string; nextMenstruation: string } | null = null;
  if (latest && defaults) {
    const lutealPhase = latest.phases.find((p) => p.phaseType === "LUTEAL");
    const ovulationPhase = latest.phases.find((p) => p.phaseType === "OVULATION");

    if (lutealPhase && ovulationPhase) {
      const nextMenstruationDate = new Date(lutealPhase.endDate);
      nextMenstruationDate.setUTCDate(nextMenstruationDate.getUTCDate() + 1);
      prediction = {
        nextOvulation: ovulationPhase.startDate.toISOString(),
        nextMenstruation: nextMenstruationDate.toISOString(),
      };
    } else {
      const calc = calculateCyclePrediction(latest.menstruationStartDate, {
        cycleLengthDays: defaults.cycleLengthDays,
        menstruationDays: defaults.menstruationDays,
        ovulationDays: defaults.ovulationDays,
        lutealDays: defaults.lutealDays,
      });
      prediction = {
        nextOvulation: calc.nextOvulation.toISOString(),
        nextMenstruation: calc.nextMenstruation.toISOString(),
      };
    }
  }

  return ok({
    month,
    cycles,
    prediction,
  });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return fail("Unauthorized", 401);
  }

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return fail("Invalid cycle payload", 400);
  }

  const { managedPersonId, menstruationStartDate: msDateStr, notes } = parsed.data;

  const defaults = await prisma.cycleDefaults.findFirst({
    where: { managedPersonId, managedPerson: { userId } },
  });
  if (!defaults) {
    return fail("Cycle defaults are missing for this person", 404);
  }

  if (
    defaults.menstruationDays + defaults.ovulationDays + defaults.lutealDays >=
    defaults.cycleLengthDays
  ) {
    return fail("Defaults are invalid. Adjust phase lengths first", 400);
  }

  const menstruationStartDate = parseDateInput(msDateStr);

  const monthStart = startOfMonth(menstruationStartDate);
  const monthEnd = endOfMonth(menstruationStartDate);
  const existing = await prisma.cycleInstance.findFirst({
    where: {
      managedPersonId,
      menstruationStartDate: { gte: monthStart, lte: monthEnd },
    },
  });
  if (existing) {
    return fail("A cycle already exists for this month", 409);
  }

  const prediction = calculateCyclePrediction(menstruationStartDate, {
    cycleLengthDays: defaults.cycleLengthDays,
    menstruationDays: defaults.menstruationDays,
    ovulationDays: defaults.ovulationDays,
    lutealDays: defaults.lutealDays,
  });

  const created = await prisma.cycleInstance.create({
    data: {
      managedPersonId,
      menstruationStartDate,
      cycleLengthDays: defaults.cycleLengthDays,
      menstruationDays: defaults.menstruationDays,
      ovulationDays: defaults.ovulationDays,
      lutealDays: defaults.lutealDays,
      notes,
      phases: {
        create: prediction.phases.map((phase) => ({
          phaseType: phase.phaseType,
          startDate: phase.startDate,
          endDate: phase.endDate,
        })),
      },
    },
    include: { phases: true },
  });

  await prisma.auditLog.create({
    data: {
      userId,
      action: AuditAction.CYCLE_CREATED,
      metadata: {
        managedPersonId,
        cycleId: created.id,
        menstruationStartDate: msDateStr,
      },
    },
  });

  return ok(created, { status: 201 });
}
