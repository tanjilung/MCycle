export type PhaseTypeName = "MENSTRUATION" | "FOLLICULAR" | "OVULATION" | "LUTEAL";

export type PhaseView = {
  id: string;
  phaseType: PhaseTypeName;
  startDate: string;
  endDate: string;
  isEdited: boolean;
};

export type CycleView = {
  id: string;
  menstruationStartDate: string;
  notes: string | null;
  phases: PhaseView[];
};

export type PredictionView = {
  nextOvulation: string;
  nextMenstruation: string;
} | null;
