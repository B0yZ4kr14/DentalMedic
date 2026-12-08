/**
 * The ceiling on an uploaded file.
 *
 * Every upload has its own limit — a clinic logo is small, an import
 * spreadsheet is not — and MAX_FILE_SIZE, when it is set, is a global ceiling
 * over all of them: it can only lower a limit, never raise one. Left unset
 * (the default) every endpoint keeps exactly the limit it always had, so
 * setting it is a decision an installation makes on purpose.
 *
 * The limit that applies is the smaller of the two, and it is the number the
 * error message gives, so what the person is told is what was enforced. The
 * browser's own pre-check keeps the endpoint's limit — it cannot read this
 * variable — and the server remains the authority that refuses the file.
 */

const MB = 1024 * 1024

/** The limit that applies to an upload of its own size, in bytes. */
export function uploadLimitBytes(ownLimit: number): number {
  const configured = Number(process.env.MAX_FILE_SIZE)
  if (!Number.isFinite(configured) || configured <= 0) return ownLimit
  return Math.min(ownLimit, configured)
}

/** The limit as it is written in a message: "20 MB", "2 MB", "512 KB". */
export function formatUploadLimit(bytes: number): string {
  return bytes >= MB ? `${Math.round(bytes / MB)} MB` : `${Math.round(bytes / 1024)} KB`
}
