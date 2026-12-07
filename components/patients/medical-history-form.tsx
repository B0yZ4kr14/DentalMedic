'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useTranslations } from 'next-intl'

/**
 * The clinical facts about a patient: what the clinician has to know before
 * treating them.
 *
 * The record is shown in the patient page, in the appointment page and in
 * the video room, and the risk analysis reads it, so it has to be filled in
 * somewhere. This is that place.
 */

export type MedicalHistoryValue = {
  hasAllergies: boolean
  drugAllergies: string
  foodAllergies: string
  materialAllergies: string
  hasDiabetes: boolean
  diabetesType: string
  hasHypertension: boolean
  hasHeartDisease: boolean
  heartCondition: string
  hasBleedingDisorder: boolean
  hasAsthma: boolean
  hasThyroid: boolean
  thyroidType: string
  hasHepatitis: boolean
  hepatitisType: string
  hasHiv: boolean
  hasEpilepsy: boolean
  isPregnant: boolean
  otherConditions: string
  currentMedications: string
  previousDentalWork: string
  dentalAnxietyLevel: string
  familyDentalHistory: string
  smokingStatus: string
  alcoholConsumption: string
  tobaccoChewing: boolean
  additionalNotes: string
}

export const emptyMedicalHistory: MedicalHistoryValue = {
  hasAllergies: false,
  drugAllergies: '',
  foodAllergies: '',
  materialAllergies: '',
  hasDiabetes: false,
  diabetesType: '',
  hasHypertension: false,
  hasHeartDisease: false,
  heartCondition: '',
  hasBleedingDisorder: false,
  hasAsthma: false,
  hasThyroid: false,
  thyroidType: '',
  hasHepatitis: false,
  hepatitisType: '',
  hasHiv: false,
  hasEpilepsy: false,
  isPregnant: false,
  otherConditions: '',
  currentMedications: '',
  previousDentalWork: '',
  dentalAnxietyLevel: '',
  familyDentalHistory: '',
  smokingStatus: 'NEVER',
  alcoholConsumption: 'NEVER',
  tobaccoChewing: false,
  additionalNotes: '',
}

/** The record as the API sends it, mapped onto the form. */
export function medicalHistoryFromApi(history: any): MedicalHistoryValue {
  if (!history) return { ...emptyMedicalHistory }
  return {
    hasAllergies: !!history.hasAllergies,
    drugAllergies: history.drugAllergies || '',
    foodAllergies: history.foodAllergies || '',
    materialAllergies: history.materialAllergies || '',
    hasDiabetes: !!history.hasDiabetes,
    diabetesType: history.diabetesType || '',
    hasHypertension: !!history.hasHypertension,
    hasHeartDisease: !!history.hasHeartDisease,
    heartCondition: history.heartCondition || '',
    hasBleedingDisorder: !!history.hasBleedingDisorder,
    hasAsthma: !!history.hasAsthma,
    hasThyroid: !!history.hasThyroid,
    thyroidType: history.thyroidType || '',
    hasHepatitis: !!history.hasHepatitis,
    hepatitisType: history.hepatitisType || '',
    hasHiv: !!history.hasHiv,
    hasEpilepsy: !!history.hasEpilepsy,
    isPregnant: !!history.isPregnant,
    otherConditions: history.otherConditions || '',
    currentMedications: history.currentMedications || '',
    previousDentalWork: history.previousDentalWork || '',
    dentalAnxietyLevel:
      history.dentalAnxietyLevel != null ? String(history.dentalAnxietyLevel) : '',
    familyDentalHistory: history.familyDentalHistory || '',
    smokingStatus: history.smokingStatus || 'NEVER',
    alcoholConsumption: history.alcoholConsumption || 'NEVER',
    tobaccoChewing: !!history.tobaccoChewing,
    additionalNotes: history.additionalNotes || '',
  }
}

/** The form, as the API expects it. The empty fields are left out. */
export function medicalHistoryToApi(value: MedicalHistoryValue) {
  const text = (raw: string) => (raw.trim() ? raw.trim() : null)
  return {
    hasAllergies: value.hasAllergies,
    drugAllergies: text(value.drugAllergies),
    foodAllergies: text(value.foodAllergies),
    materialAllergies: text(value.materialAllergies),
    hasDiabetes: value.hasDiabetes,
    diabetesType: text(value.diabetesType),
    hasHypertension: value.hasHypertension,
    hasHeartDisease: value.hasHeartDisease,
    heartCondition: text(value.heartCondition),
    hasBleedingDisorder: value.hasBleedingDisorder,
    hasAsthma: value.hasAsthma,
    hasThyroid: value.hasThyroid,
    thyroidType: text(value.thyroidType),
    hasHepatitis: value.hasHepatitis,
    hepatitisType: text(value.hepatitisType),
    hasHiv: value.hasHiv,
    hasEpilepsy: value.hasEpilepsy,
    isPregnant: value.isPregnant,
    otherConditions: text(value.otherConditions),
    currentMedications: text(value.currentMedications),
    previousDentalWork: text(value.previousDentalWork),
    dentalAnxietyLevel: value.dentalAnxietyLevel.trim() ? Number(value.dentalAnxietyLevel) : null,
    familyDentalHistory: text(value.familyDentalHistory),
    smokingStatus: value.smokingStatus || 'NEVER',
    alcoholConsumption: value.alcoholConsumption || 'NEVER',
    tobaccoChewing: value.tobaccoChewing,
    additionalNotes: text(value.additionalNotes),
  }
}

type Props = {
  value: MedicalHistoryValue
  onChange: (value: MedicalHistoryValue) => void
}

export function MedicalHistoryForm({ value, onChange }: Props) {
  const t = useTranslations('patients.medicalHistory')

  const set = (field: keyof MedicalHistoryValue, fieldValue: string | boolean) =>
    onChange({ ...value, [field]: fieldValue })

  return (
    <div className="space-y-6">
      {/* Allergies */}
      <div className="space-y-3">
        <Label className="text-base">{t('allergies')}</Label>
        <div className="flex items-center gap-2">
          <Checkbox
            id="mh-has-allergies"
            checked={value.hasAllergies}
            onCheckedChange={(checked) => set('hasAllergies', checked === true)}
          />
          <Label htmlFor="mh-has-allergies" className="font-normal">
            {t('hasAllergies')}
          </Label>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="mh-drug-allergies">{t('drugAllergies')}</Label>
            <Input
              id="mh-drug-allergies"
              value={value.drugAllergies}
              onChange={(event) => set('drugAllergies', event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mh-food-allergies">{t('foodAllergies')}</Label>
            <Input
              id="mh-food-allergies"
              value={value.foodAllergies}
              onChange={(event) => set('foodAllergies', event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mh-material-allergies">{t('materialAllergies')}</Label>
            <Input
              id="mh-material-allergies"
              value={value.materialAllergies}
              onChange={(event) => set('materialAllergies', event.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Conditions */}
      <div className="space-y-3">
        <Label className="text-base">{t('conditions')}</Label>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-diabetes"
              checked={value.hasDiabetes}
              onCheckedChange={(checked) => set('hasDiabetes', checked === true)}
            />
            <Label htmlFor="mh-diabetes" className="font-normal">
              {t('hasDiabetes')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-hypertension"
              checked={value.hasHypertension}
              onCheckedChange={(checked) => set('hasHypertension', checked === true)}
            />
            <Label htmlFor="mh-hypertension" className="font-normal">
              {t('hasHypertension')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-heart-disease"
              checked={value.hasHeartDisease}
              onCheckedChange={(checked) => set('hasHeartDisease', checked === true)}
            />
            <Label htmlFor="mh-heart-disease" className="font-normal">
              {t('hasHeartDisease')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-bleeding"
              checked={value.hasBleedingDisorder}
              onCheckedChange={(checked) => set('hasBleedingDisorder', checked === true)}
            />
            <Label htmlFor="mh-bleeding" className="font-normal">
              {t('hasBleedingDisorder')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-asthma"
              checked={value.hasAsthma}
              onCheckedChange={(checked) => set('hasAsthma', checked === true)}
            />
            <Label htmlFor="mh-asthma" className="font-normal">
              {t('hasAsthma')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-thyroid"
              checked={value.hasThyroid}
              onCheckedChange={(checked) => set('hasThyroid', checked === true)}
            />
            <Label htmlFor="mh-thyroid" className="font-normal">
              {t('hasThyroid')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-hepatitis"
              checked={value.hasHepatitis}
              onCheckedChange={(checked) => set('hasHepatitis', checked === true)}
            />
            <Label htmlFor="mh-hepatitis" className="font-normal">
              {t('hasHepatitis')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-hiv"
              checked={value.hasHiv}
              onCheckedChange={(checked) => set('hasHiv', checked === true)}
            />
            <Label htmlFor="mh-hiv" className="font-normal">
              {t('hasHiv')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-epilepsy"
              checked={value.hasEpilepsy}
              onCheckedChange={(checked) => set('hasEpilepsy', checked === true)}
            />
            <Label htmlFor="mh-epilepsy" className="font-normal">
              {t('hasEpilepsy')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mh-pregnant"
              checked={value.isPregnant}
              onCheckedChange={(checked) => set('isPregnant', checked === true)}
            />
            <Label htmlFor="mh-pregnant" className="font-normal">
              {t('isPregnant')}
            </Label>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="mh-diabetes-type">{t('diabetesType')}</Label>
            <Input
              id="mh-diabetes-type"
              value={value.diabetesType}
              onChange={(event) => set('diabetesType', event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mh-heart-condition">{t('heartCondition')}</Label>
            <Input
              id="mh-heart-condition"
              value={value.heartCondition}
              onChange={(event) => set('heartCondition', event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mh-thyroid-type">{t('thyroidType')}</Label>
            <Input
              id="mh-thyroid-type"
              value={value.thyroidType}
              onChange={(event) => set('thyroidType', event.target.value)}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="mh-other-conditions">{t('otherConditions')}</Label>
          <Textarea
            id="mh-other-conditions"
            rows={2}
            value={value.otherConditions}
            onChange={(event) => set('otherConditions', event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="mh-medications">{t('currentMedications')}</Label>
          <Textarea
            id="mh-medications"
            rows={2}
            value={value.currentMedications}
            onChange={(event) => set('currentMedications', event.target.value)}
          />
        </div>
      </div>

      {/* Dental */}
      <div className="space-y-3">
        <Label className="text-base">{t('dental')}</Label>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="mh-previous-work">{t('previousDentalWork')}</Label>
            <Textarea
              id="mh-previous-work"
              rows={2}
              value={value.previousDentalWork}
              onChange={(event) => set('previousDentalWork', event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mh-family-history">{t('familyDentalHistory')}</Label>
            <Textarea
              id="mh-family-history"
              rows={2}
              value={value.familyDentalHistory}
              onChange={(event) => set('familyDentalHistory', event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mh-anxiety">{t('dentalAnxietyLevel')}</Label>
            <Input
              id="mh-anxiety"
              type="number"
              min={0}
              max={10}
              value={value.dentalAnxietyLevel}
              onChange={(event) => set('dentalAnxietyLevel', event.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Habits */}
      <div className="space-y-3">
        <Label className="text-base">{t('habits')}</Label>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="mh-smoking">{t('smokingStatus')}</Label>
            <Select
              value={value.smokingStatus}
              onValueChange={(next) => set('smokingStatus', next)}
            >
              <SelectTrigger id="mh-smoking">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NEVER">{t('smoking.never')}</SelectItem>
                <SelectItem value="FORMER">{t('smoking.former')}</SelectItem>
                <SelectItem value="CURRENT">{t('smoking.current')}</SelectItem>
                <SelectItem value="OCCASIONAL">{t('smoking.occasional')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mh-alcohol">{t('alcoholConsumption')}</Label>
            <Select
              value={value.alcoholConsumption}
              onValueChange={(next) => set('alcoholConsumption', next)}
            >
              <SelectTrigger id="mh-alcohol">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NEVER">{t('alcohol.never')}</SelectItem>
                <SelectItem value="OCCASIONAL">{t('alcohol.occasional')}</SelectItem>
                <SelectItem value="MODERATE">{t('alcohol.moderate')}</SelectItem>
                <SelectItem value="HEAVY">{t('alcohol.heavy')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-2 pb-2">
            <Checkbox
              id="mh-tobacco"
              checked={value.tobaccoChewing}
              onCheckedChange={(checked) => set('tobaccoChewing', checked === true)}
            />
            <Label htmlFor="mh-tobacco" className="font-normal">
              {t('tobaccoChewing')}
            </Label>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="mh-notes">{t('additionalNotes')}</Label>
          <Textarea
            id="mh-notes"
            rows={3}
            value={value.additionalNotes}
            onChange={(event) => set('additionalNotes', event.target.value)}
          />
        </div>
      </div>
    </div>
  )
}
