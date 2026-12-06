/**
 * Whether this installation sends e-mail at all.
 *
 * The installation this was written for runs without a mail server: it signs
 * people in locally (user + password) and the clinic reaches its patients by
 * phone. `EMAIL_ENABLED=false` switches every outgoing e-mail off — reminders,
 * confirmations, the staff's manual sends — without touching the code paths
 * that would otherwise fire them, so nothing fails halfway and the
 * appointment still gets booked.
 *
 * On by default: an installation that configures SMTP and says nothing keeps
 * sending.
 */
export function emailEnabled(): boolean {
  return process.env.EMAIL_ENABLED !== 'false'
}

/**
 * The reason recorded on a log row that was not sent because the
 * installation has e-mail switched off.
 */
export const NOTE_EMAIL_DISABLED = 'Not sent: e-mail is disabled on this installation.'
