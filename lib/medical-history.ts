import { z } from 'zod'
import type { Prisma } from './generated/prisma/client'

/**
 * The medical history of a patient.
 *
 * The record holds the facts a clinician needs before touching a patient:
 * allergies, the conditions that change the way treatment is done, the
 * medicines being taken and the previous dental work.
 *
 * The application shows this record in three places (the patient page, the
 * appointment page and the video room) and the risk analysis reads it, so it
 * has to be writable. It is written from two places: the patient form and
 * the API.
 */

// A field may be left out (keep what is stored) or sent as null (clear it).
const optionalText = z.string().trim().max(5000).nullable().optional()

export const medicalHistorySchema = z.object({
  // Allergies
  hasAllergies: z.boolean().nullable().optional(),
  drugAllergies: optionalText,
  foodAllergies: optionalText,
  materialAllergies: optionalText,

  // Conditions that change the treatment
  hasDiabetes: z.boolean().nullable().optional(),
  diabetesType: optionalText,
  hasHypertension: z.boolean().nullable().optional(),
  hasHeartDisease: z.boolean().nullable().optional(),
  heartCondition: optionalText,
  hasBleedingDisorder: z.boolean().nullable().optional(),
  hasAsthma: z.boolean().nullable().optional(),
  hasThyroid: z.boolean().nullable().optional(),
  thyroidType: optionalText,
  hasHepatitis: z.boolean().nullable().optional(),
  hepatitisType: optionalText,
  hasHiv: z.boolean().nullable().optional(),
  hasEpilepsy: z.boolean().nullable().optional(),
  isPregnant: z.boolean().nullable().optional(),
  pregnancyWeeks: z.number().int().min(0).max(45).nullable().optional(),

  otherConditions: optionalText,
  currentMedications: optionalText,

  // Dental
  previousDentalWork: optionalText,
  lastDentalVisit: z.coerce.date().nullable().optional(),
  dentalAnxietyLevel: z.number().int().min(0).max(10).nullable().optional(),
  familyDentalHistory: optionalText,

  // Habits
  smokingStatus: z.enum(['NEVER', 'FORMER', 'CURRENT', 'OCCASIONAL']).nullable().optional(),
  alcoholConsumption: z.enum(['NEVER', 'OCCASIONAL', 'MODERATE', 'HEAVY']).nullable().optional(),
  tobaccoChewing: z.boolean().nullable().optional(),

  additionalNotes: optionalText,
})

export type MedicalHistoryInput = z.infer<typeof medicalHistorySchema>

/**
 * Accepts the two shapes a caller can send and returns the validated fields.
 *
 * - an object with the fields above, validated and stripped of anything
 *   unknown;
 * - a plain string, which the forms that only have one free-text box send:
 *   it is kept as the additional notes.
 *
 * Returns null when there is nothing to write, so the caller can leave the
 * record alone instead of creating an empty one.
 */
export function parseMedicalHistory(value: unknown): MedicalHistoryInput | null {
  if (value === undefined || value === null || value === '') return null

  if (typeof value === 'string') {
    const notes = value.trim()
    return notes ? { additionalNotes: notes } : null
  }

  if (typeof value !== 'object') {
    throw new Error('The medical history must be an object or a text')
  }

  const parsed = medicalHistorySchema.safeParse(value)
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
    )
  }

  const data = parsed.data
  const hasSomething = Object.values(data).some((value) => value !== undefined)
  return hasSomething ? data : null
}

/**
 * The fields of the record, ready for Prisma. Undefined fields are left out
 * so an update does not wipe what is already stored.
 */
export function medicalHistoryData(
  history: MedicalHistoryInput
): Prisma.MedicalHistoryCreateWithoutPatientInput {
  return {
    hasAllergies: history.hasAllergies,
    drugAllergies: history.drugAllergies,
    foodAllergies: history.foodAllergies,
    materialAllergies: history.materialAllergies,
    hasDiabetes: history.hasDiabetes,
    diabetesType: history.diabetesType,
    hasHypertension: history.hasHypertension,
    hasHeartDisease: history.hasHeartDisease,
    heartCondition: history.heartCondition,
    hasBleedingDisorder: history.hasBleedingDisorder,
    hasAsthma: history.hasAsthma,
    hasThyroid: history.hasThyroid,
    thyroidType: history.thyroidType,
    hasHepatitis: history.hasHepatitis,
    hepatitisType: history.hepatitisType,
    hasHiv: history.hasHiv,
    hasEpilepsy: history.hasEpilepsy,
    isPregnant: history.isPregnant,
    pregnancyWeeks: history.pregnancyWeeks,
    otherConditions: history.otherConditions,
    currentMedications: history.currentMedications,
    previousDentalWork: history.previousDentalWork,
    lastDentalVisit: history.lastDentalVisit,
    dentalAnxietyLevel: history.dentalAnxietyLevel,
    familyDentalHistory: history.familyDentalHistory,
    smokingStatus: history.smokingStatus,
    alcoholConsumption: history.alcoholConsumption,
    tobaccoChewing: history.tobaccoChewing,
    additionalNotes: history.additionalNotes,
  } as Prisma.MedicalHistoryCreateWithoutPatientInput
}
