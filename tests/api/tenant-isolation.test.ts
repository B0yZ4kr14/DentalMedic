// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import prisma from '@/tests/__mocks__/prisma'

// The services read the shared Prisma client.
vi.mock('@/lib/prisma', () => ({ prisma, default: prisma }))

const { generateInvoiceNo, generatePaymentNo, generateClaimNo } =
  await import('@/lib/billing-utils')
const { templateService } = await import('@/lib/services/template.service')
const { bookFromWaitlist } = await import('@/lib/services/smart-scheduler')
const { smsService } = await import('@/lib/services/sms.service')

// ═════════════════════════════════════════════════════════════════════════════
// The numbers of an invoice, a payment or a claim belong to a clinic
// ═════════════════════════════════════════════════════════════════════════════

describe('the numbering of the clinic', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(prisma.invoice.findFirst as any).mockResolvedValue({ invoiceNo: 'INV-202612-0007' })
    ;(prisma.payment.findFirst as any).mockResolvedValue({ paymentNo: 'PAY-202612-0003' })
    ;(prisma.insuranceClaim.findFirst as any).mockResolvedValue({ claimNumber: 'CLM-202612-0002' })
  })

  // The next number was taken from the highest number of the whole
  // installation: the numbering of a clinic depended on the activity of the
  // others, and it disclosed how much they had invoiced.
  it('takes the next invoice number from the clinic itself', async () => {
    const number = await generateInvoiceNo(prisma, 'h1')

    expect(prisma.invoice.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ hospitalId: 'h1' }) })
    )
    expect(number).toBe('INV-202612-0008')
  })

  it('takes the next payment number from the clinic itself', async () => {
    const number = await generatePaymentNo(prisma, 'h1')

    expect(prisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ hospitalId: 'h1' }) })
    )
    expect(number).toBe('PAY-202612-0004')
  })

  it('takes the next claim number from the clinic itself', async () => {
    const number = await generateClaimNo(prisma, 'h1')

    expect(prisma.insuranceClaim.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ hospitalId: 'h1' }) })
    )
    expect(number).toBe('CLM-202612-0003')
  })

  it('starts at one for a clinic that has no document yet', async () => {
    ;(prisma.invoice.findFirst as any).mockResolvedValue(null)

    expect(await generateInvoiceNo(prisma, 'h1')).toBe('INV-202612-0001')
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// A communication template belongs to a clinic
// ═════════════════════════════════════════════════════════════════════════════

describe('the communication template of a clinic', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(prisma.communicationTemplate.findFirst as any).mockResolvedValue({
      id: 't1',
      hospitalId: 'h1',
      content: 'Olá {{patientName}}',
      isActive: true,
    })
    ;(prisma.communicationTemplate.update as any).mockResolvedValue({ id: 't1' })
    ;(prisma.communicationTemplate.delete as any).mockResolvedValue({ id: 't1' })
  })

  it('reads the template inside the clinic', async () => {
    await templateService.getTemplate('t1', 'h1')

    expect(prisma.communicationTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: 't1', hospitalId: 'h1' },
    })
  })

  it('refuses to update the template of another clinic', async () => {
    ;(prisma.communicationTemplate.findFirst as any).mockResolvedValue(null)

    await expect(templateService.updateTemplate('t1', { name: 'other' }, 'h2')).rejects.toThrow(
      'Template not found'
    )
    expect(prisma.communicationTemplate.update).not.toHaveBeenCalled()
  })

  it('refuses to delete the template of another clinic', async () => {
    ;(prisma.communicationTemplate.findFirst as any).mockResolvedValue(null)

    await expect(templateService.deleteTemplate('t1', 'h2')).rejects.toThrow('Template not found')
    expect(prisma.communicationTemplate.delete).not.toHaveBeenCalled()
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// The waiting list of a clinic
// ═════════════════════════════════════════════════════════════════════════════

describe('the waiting list of a clinic', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(prisma.waitlist.update as any).mockResolvedValue({ id: 'w1' })
  })

  it('books the entry inside the clinic', async () => {
    await bookFromWaitlist('w1', 'a1', 'h1')

    expect(prisma.waitlist.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'w1', hospitalId: 'h1' } })
    )
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// The template of a message belongs to a clinic
// ═════════════════════════════════════════════════════════════════════════════

describe('the template of a message', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(prisma.communicationTemplate.findFirst as any).mockResolvedValue({
      id: 't1',
      hospitalId: 'h1',
      content: 'Olá {{patientName}}',
      isActive: true,
    })
  })

  it('takes the template from inside the clinic', async () => {
    const content = await smsService.processTemplate('t1', { patientName: 'Ana' }, 'h1')

    expect(prisma.communicationTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: 't1', hospitalId: 'h1' },
    })
    expect(content).toBe('Olá Ana')
  })

  it('does not use the template of another clinic', async () => {
    ;(prisma.communicationTemplate.findFirst as any).mockResolvedValue(null)

    await expect(smsService.processTemplate('t1', { patientName: 'Ana' }, 'h2')).rejects.toThrow(
      'Template not found or inactive'
    )
  })
})
