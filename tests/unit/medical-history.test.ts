// @ts-nocheck
import { describe, it, expect } from 'vitest'
import { medicalHistoryData, parseMedicalHistory } from '@/lib/medical-history'

describe('parseMedicalHistory', () => {
  it('returns nothing when there is no history', () => {
    expect(parseMedicalHistory(undefined)).toBeNull()
    expect(parseMedicalHistory(null)).toBeNull()
    expect(parseMedicalHistory('')).toBeNull()
    expect(parseMedicalHistory({})).toBeNull()
  })

  it('keeps the fields of an object', () => {
    const parsed = parseMedicalHistory({
      hasAllergies: true,
      drugAllergies: 'Penicillin',
      hasDiabetes: true,
      diabetesType: 'Type 2',
    })

    expect(parsed).toEqual({
      hasAllergies: true,
      drugAllergies: 'Penicillin',
      hasDiabetes: true,
      diabetesType: 'Type 2',
    })
  })

  it('drops the fields it does not know', () => {
    const parsed = parseMedicalHistory({ hasAllergies: true, somethingElse: 'ignored' })

    expect(parsed).toEqual({ hasAllergies: true })
  })

  it('accepts a plain text as the notes', () => {
    expect(parseMedicalHistory('No known allergies')).toEqual({
      additionalNotes: 'No known allergies',
    })
  })

  it('rejects a text that is only spaces', () => {
    expect(parseMedicalHistory('   ')).toBeNull()
  })

  it('rejects a value that is neither an object nor a text', () => {
    expect(() => parseMedicalHistory(42)).toThrow()
  })

  it('rejects a field of the wrong type', () => {
    expect(() => parseMedicalHistory({ hasDiabetes: 'yes please' })).toThrow()
    expect(() => parseMedicalHistory({ dentalAnxietyLevel: 99 })).toThrow()
    expect(() => parseMedicalHistory({ smokingStatus: 'SOMETIMES' })).toThrow()
  })

  it('accepts a null, which clears the field', () => {
    const parsed = parseMedicalHistory({ drugAllergies: null, hasAllergies: false })

    expect(parsed).toEqual({ drugAllergies: null, hasAllergies: false })
  })
})

describe('medicalHistoryData', () => {
  it('maps the fields the database stores', () => {
    const data = medicalHistoryData({
      hasAllergies: true,
      drugAllergies: 'Penicillin',
      hasDiabetes: true,
      diabetesType: 'Type 2',
      currentMedications: 'Metformin',
    })

    expect(data.hasAllergies).toBe(true)
    expect(data.drugAllergies).toBe('Penicillin')
    expect(data.hasDiabetes).toBe(true)
    expect(data.diabetesType).toBe('Type 2')
    expect(data.currentMedications).toBe('Metformin')
  })

  it('leaves the fields it does not know out', () => {
    const data = medicalHistoryData({ hasAllergies: true })

    expect(data.hasAllergies).toBe(true)
    expect(data.drugAllergies).toBeUndefined()
    expect('drugAllergies' in data).toBe(true)
  })
})
