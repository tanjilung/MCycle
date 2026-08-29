import { addDays } from "date-fns";

export const DEFAULT_CYCLE_DEFAULTS: CycleDefaults = {
  cycleLengthDays: 28,
  menstruationDays: 5,
  ovulationDays: 1,
  lutealDays: 14,
};

export type CycleDefaults = {
  cycleLengthDays: number;
  menstruationDays: number;
  ovulationDays: number;
  lutealDays: number;
};

export type PhaseWindow = {
  phaseType: "MENSTRUATION" | "FOLLICULAR" | "OVULATION" | "LUTEAL";
  startDate: Date;
  endDate: Date;
};

export type CyclePrediction = {
  phases: PhaseWindow[];
  nextOvulation: Date;
  nextMenstruation: Date;
};

export function calculateCyclePrediction(
  menstruationStartDate: Date,
  defaults: CycleDefaults,
): CyclePrediction {
  const { cycleLengthDays, menstruationDays, ovulationDays, lutealDays } = defaults;

  if (cycleLengthDays < 15 || cycleLengthDays > 60) {
    throw new Error("Cycle length is out of supported range");
  }

  const ovulationStartOffset = cycleLengthDays - lutealDays - ovulationDays;
  const lutealStartOffset = cycleLengthDays - lutealDays;

  const menstruationStart = startOfDayUtc(menstruationStartDate);
  const menstruationEnd = addDays(menstruationStart, menstruationDays - 1);
  const follicularStart = addDays(menstruationEnd, 1);
  const follicularEnd = addDays(menstruationStart, ovulationStartOffset - 1);
  const ovulationStart = addDays(menstruationStart, ovulationStartOffset);
  const ovulationEnd = addDays(ovulationStart, ovulationDays - 1);
  const lutealStart = addDays(menstruationStart, lutealStartOffset);
  const lutealEnd = addDays(menstruationStart, cycleLengthDays - 1);

  const phases: PhaseWindow[] = [
    { phaseType: "MENSTRUATION", startDate: menstruationStart, endDate: menstruationEnd },
    { phaseType: "FOLLICULAR", startDate: follicularStart, endDate: follicularEnd },
    { phaseType: "OVULATION", startDate: ovulationStart, endDate: ovulationEnd },
    { phaseType: "LUTEAL", startDate: lutealStart, endDate: lutealEnd },
  ];

  return {
    phases,
    nextOvulation: ovulationStart,
    nextMenstruation: addDays(menstruationStart, cycleLengthDays),
  };
}

export function calculatePhaseWindowsISO(
  menstruationStartISO: string,
  defaults: CycleDefaults,
): Record<PhaseWindow["phaseType"], { startDate: string; endDate: string }> {
  const prediction = calculateCyclePrediction(new Date(menstruationStartISO), defaults);
  const toISO = (date: Date) => date.toISOString().slice(0, 10);

  return Object.fromEntries(
    prediction.phases.map((phase) => [
      phase.phaseType,
      { startDate: toISO(phase.startDate), endDate: toISO(phase.endDate) },
    ]),
  ) as Record<PhaseWindow["phaseType"], { startDate: string; endDate: string }>;
}

function startOfDayUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}
