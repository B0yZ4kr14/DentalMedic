import { NextResponse } from 'next/server'
import { z } from 'zod'

/**
 * Answers a request that failed the validation with 400 and the details of
 * what is wrong.
 *
 * A body that does not fit the schema is the caller's mistake, not a failure
 * of the server: returning 500 for it hides the cause behind a generic
 * "something went wrong" and makes the clients retry a request that can
 * never succeed. Returns null when the error is not a validation error, so
 * the caller can carry on with its own error handling.
 *
 * It lives in its own module, apart from the authentication helpers, because
 * the routes import it on the error path and the tests replace the
 * authentication module wholesale.
 */
export function zodErrorResponse(error: unknown): NextResponse | null {
  if (!(error instanceof z.ZodError)) return null

  return NextResponse.json(
    {
      error: 'Invalid input',
      details: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    },
    { status: 400 }
  )
}
