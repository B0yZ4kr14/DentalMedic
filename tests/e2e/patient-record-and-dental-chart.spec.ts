import { test, expect } from './fixtures/auth'

/**
 * The patient record with the whole form, and the dental chart filled in
 * through the interface.
 *
 * The walkthrough that runs on the host drives the API; this drives the
 * screen. The form a receptionist fills in and the chart a clinician marks
 * on are the two ends of the same chain, and both are checked here: what
 * the form sends is what the record keeps, and what is marked on the tooth
 * is what the chart shows afterwards.
 *
 * The record is read back through the session of the same browser, so the
 * check is about the data that was kept, not about what the screen happens
 * to display.
 */

const stamp = Date.now()
const suffix = String(stamp % 100000).padStart(5, '0')
const lastName = `Ficticia ${suffix}`
const phone = `98765${suffix}`

/** The patient of the clinic, read through the session of the browser. */
async function firstPatient(page) {
  const response = await page.request.get('/api/patients?limit=1')
  const data = await response.json()
  return (data.patients || [])[0]
}

/**
 * Clicks a control until it holds the state that was asked for.
 *
 * A click that lands before the page is ready is lost: the control is drawn
 * by the server and only becomes a control when the page takes over. The
 * wait for the state tells the two apart, and the click is repeated only
 * when the state did not change.
 */
async function toggle(locator, attribute: string, wanted: string) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await locator.click()
    try {
      await expect(locator).toHaveAttribute(attribute, wanted, { timeout: 2000 })
      return
    } catch {
      // The click did not take: the page was not ready yet.
    }
  }
  await expect(locator).toHaveAttribute(attribute, wanted)
}

test.describe('Patient record with the whole form', () => {
  test('the form keeps every field it was given', async ({ adminPage: page }) => {
    await page.goto('/patients/new')

    await page.getByLabel('First Name *').fill('Carla')
    await page.getByLabel('Last Name *').fill(lastName)
    await page.getByLabel('Date of Birth').fill('1990-04-17')
    await page.getByLabel('Age').fill('36')

    // The two selects. The label points at the control, so the control is
    // found by its accessible name — a select without that association has
    // no name at all for whoever cannot see it.
    await page.getByRole('combobox', { name: 'Gender' }).click()
    await page.getByRole('option', { name: 'Female' }).click()
    await page.getByRole('combobox', { name: 'Blood Group' }).click()
    await page.getByRole('option', { name: 'O+' }).click()

    await page.getByLabel('Phone *').fill(phone)
    await page.getByLabel('Alternate Phone').fill(`98766${suffix}`)
    await page.getByLabel('Email').fill(`carla.${suffix}@example.invalid`)
    await page.getByLabel('Address').fill('Rua das Flores, 42')
    await page.getByLabel('City').fill('Chennai')
    // The state is a list of the regions of the country of the clinic.
    await page.getByRole('combobox', { name: 'State' }).click()
    await page.getByRole('option', { name: 'Tamil Nadu' }).click()
    await page.getByLabel('Pincode').fill('600002')
    await page.getByLabel('Aadhar Number').fill('123456789012')
    await page.getByLabel('Occupation').fill('Enfermeira')
    await page.getByLabel('Referred By').fill('Dr. Ficticio')
    await page.getByLabel('Contact Name').fill('Rui Ficticio')
    await page.getByLabel('Contact Phone').fill(`98767${suffix}`)
    await page.getByLabel('Relation').fill('Cônjuge')

    await page.getByRole('button', { name: 'Create Patient' }).click()

    // The record appears, and every field it was given is in it.
    await expect
      .poll(
        async () => {
          const response = await page.request.get(
            `/api/patients?search=${encodeURIComponent(lastName)}`
          )
          const data = await response.json()
          return (data.patients || []).length
        },
        { timeout: 15000 }
      )
      .toBeGreaterThan(0)

    const response = await page.request.get(`/api/patients?search=${encodeURIComponent(lastName)}`)
    const data = await response.json()
    const patient = (data.patients || [])[0]

    expect(patient.firstName).toBe('Carla')
    expect(patient.lastName).toBe(lastName)
    expect(patient.gender).toBe('FEMALE')
    expect(patient.bloodGroup).toBe('O_POSITIVE')
    expect(patient.phone).toBe(phone)
    expect(patient.email).toBe(`carla.${suffix}@example.invalid`)
    expect(patient.city).toBe('Chennai')

    // The record itself, with the fields the list does not carry.
    const detail = await (await page.request.get(`/api/patients/${patient.id}`)).json()
    const record = detail.patient || {}

    expect(record.dateOfBirth).toContain('1990-04-17')
    expect(record.age).toBe(36)
    expect(record.alternatePhone).toBe(`98766${suffix}`)
    expect(record.address).toBe('Rua das Flores, 42')
    expect(record.state).toBe('Tamil Nadu')
    expect(record.pincode).toBe('600002')
    expect(record.aadharNumber).toBe('123456789012')
    expect(record.occupation).toBe('Enfermeira')
    expect(record.referredBy).toBe('Dr. Ficticio')
    expect(record.emergencyContactName).toBe('Rui Ficticio')
    expect(record.emergencyContactPhone).toBe(`98767${suffix}`)
    expect(record.emergencyContactRelation).toBe('Cônjuge')
  })

  test('the clinical record of the patient is written and read back', async ({
    adminPage: page,
  }) => {
    const patient = await firstPatient(page)
    expect(patient).toBeTruthy()

    await page.goto(`/patients/${patient.id}/edit`)

    // The form is filled from the record when it arrives; until then it is
    // empty, and a click that lands before the page is ready is lost.
    await expect(page.getByLabel('First Name *')).not.toHaveValue('', { timeout: 15000 })

    const allergies = page.getByRole('checkbox', { name: 'Patient has allergies' })
    await toggle(allergies, 'aria-checked', 'true')

    await page.getByLabel('Drug allergies').fill('Penicillin')
    await page.getByLabel('Food allergies').fill('Nuts')
    // "Diabetes" is also the name of the field of the type of diabetes, so
    // the name has to match exactly.
    const diabetes = page.getByRole('checkbox', { name: 'Diabetes', exact: true })
    await toggle(diabetes, 'aria-checked', 'true')

    await page.getByLabel('Current medications').fill('Metformin')
    await page.getByLabel('Additional notes').fill('Histórico fictício para validação')

    await page.getByRole('button', { name: 'Save Changes' }).click()

    await expect
      .poll(
        async () => {
          const response = await page.request.get(`/api/patients/${patient.id}`)
          const data = await response.json()
          const history = (data.patient || {}).medicalHistory || {}
          return history.drugAllergies
        },
        { timeout: 15000 }
      )
      .toBe('Penicillin')

    const detail = await (await page.request.get(`/api/patients/${patient.id}`)).json()
    const history = (detail.patient || {}).medicalHistory || {}

    expect(history.hasAllergies).toBe(true)
    expect(history.drugAllergies).toBe('Penicillin')
    expect(history.foodAllergies).toBe('Nuts')
    expect(history.hasDiabetes).toBe(true)
    expect(history.currentMedications).toBe('Metformin')
    expect(history.additionalNotes).toContain('Histórico fictício')
  })
})

test.describe('Dental chart filled in', () => {
  test('marks a tooth and the chart keeps the finding', async ({ adminPage: page }) => {
    const patient = await firstPatient(page)
    expect(patient).toBeTruthy()

    await page.goto(`/patients/${patient.id}`)
    await page.getByRole('tab', { name: 'Dental Chart' }).click()

    const tooth = page.getByRole('button', { name: 'Tooth 16' })
    await expect(tooth).toBeVisible({ timeout: 15000 })
    await tooth.click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', { name: /Tooth 16/ })).toBeVisible()

    // The condition and the severity, both by their accessible name.
    await dialog.getByRole('combobox', { name: 'Condition' }).click()
    await page.getByRole('option', { name: 'Caries' }).click()
    await expect(dialog.getByRole('combobox', { name: 'Condition' })).toContainText('Caries')
    await dialog.getByRole('combobox', { name: 'Severity' }).click()
    await page.getByRole('option', { name: 'Moderate' }).click()
    await expect(dialog.getByRole('combobox', { name: 'Severity' })).toContainText('Moderate')

    // The surfaces: the mesial of tooth 16 is flagged, from the list.
    const mesial = dialog.getByRole('button', { name: 'Mesial' })
    await toggle(mesial, 'aria-pressed', 'true')

    // The tooth itself can be clicked too, and it shows the same state.
    const mesialOnTooth = dialog.getByRole('checkbox', { name: 'Mesial' })
    await expect(mesialOnTooth).toHaveAttribute('aria-checked', 'true')

    // And so can the distal, which is the other proximal edge.
    const distalOnTooth = dialog.getByRole('checkbox', { name: 'Distal' })
    await toggle(distalOnTooth, 'aria-checked', 'true')

    await dialog.getByLabel('Notes').fill('Cárie da validação automatizada')

    await dialog.getByRole('button', { name: 'Save Changes' }).click()
    await expect(dialog).toBeHidden({ timeout: 15000 })

    // What was marked is in the chart.
    await expect
      .poll(
        async () => {
          const response = await page.request.get(
            `/api/dental-chart?patientId=${patient.id}&toothNumber=16`
          )
          const data = await response.json()
          return (data.entries || []).filter((entry: any) => entry.condition === 'CARIES').length
        },
        { timeout: 15000 }
      )
      .toBeGreaterThan(0)

    const chart = await (
      await page.request.get(`/api/dental-chart?patientId=${patient.id}&toothNumber=16`)
    ).json()
    const entry = (chart.entries || []).find((item: any) => item.condition === 'CARIES')

    expect(entry.severity).toBe('MODERATE')
    expect(entry.mesial).toBe(true)
    expect(entry.distal).toBe(true)
    expect(entry.notes).toContain('validação automatizada')
    expect(entry.resolvedDate).toBeNull()

    // And the tooth shows it on the screen: the two surfaces marked are
    // painted in the colour of the caries.
    await expect(page.getByTestId('tooth-anatomy-16').locator('.fill-red-500')).toHaveCount(2)
  })

  test('the finding is still there after the page is opened again', async ({ adminPage: page }) => {
    const patient = await firstPatient(page)
    expect(patient).toBeTruthy()

    await page.goto(`/patients/${patient.id}`)
    await page.getByRole('tab', { name: 'Dental Chart' }).click()

    const tooth = page.getByRole('button', { name: 'Tooth 26' })
    await expect(tooth).toBeVisible({ timeout: 15000 })
    await tooth.click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    await dialog.getByRole('combobox', { name: 'Condition' }).click()
    await page.getByRole('option', { name: 'Filled' }).click()
    await expect(dialog.getByRole('combobox', { name: 'Condition' })).toContainText('Filled')

    const occlusal = dialog.getByRole('button', { name: 'Occlusal' })
    await toggle(occlusal, 'aria-pressed', 'true')

    await dialog.getByLabel('Notes').fill('Restauração da validação automatizada')
    await dialog.getByRole('button', { name: 'Save Changes' }).click()
    await expect(dialog).toBeHidden({ timeout: 15000 })

    // The page is opened again: the finding is still drawn on the tooth.
    await page.reload()
    await page.getByRole('tab', { name: 'Dental Chart' }).click()
    await expect(page.getByTestId('tooth-anatomy-26')).toBeVisible({ timeout: 15000 })
    await expect(page.getByTestId('tooth-anatomy-26').locator('.fill-blue-500')).toHaveCount(1)

    // And the history of the tooth says what was found there.
    await page.getByRole('button', { name: 'Tooth 26' }).click()
    const reopened = page.getByRole('dialog')
    await expect(reopened).toBeVisible()
    await expect(reopened.getByText('Restauração da validação automatizada').first()).toBeVisible()

    // The record keeps what was marked.
    const chart = await (
      await page.request.get(`/api/dental-chart?patientId=${patient.id}&toothNumber=26`)
    ).json()
    const entry = (chart.entries || []).find((item: any) => item.condition === 'FILLED')

    expect(entry).toBeTruthy()
    expect(entry.occlusal).toBe(true)
    expect(entry.notes).toContain('Restauração da validação automatizada')
  })
})
