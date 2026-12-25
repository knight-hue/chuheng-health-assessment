export const LIMITS = {
  ageYears: { min: 18, max: 100 },
  heightCm: { min: 100, max: 250 },
  weightKg: { min: 25, max: 350 },
  targetWeightKg: { min: 25, max: 350 },
  exerciseDaysPerWeek: { min: 0, max: 7 },
} as const;
