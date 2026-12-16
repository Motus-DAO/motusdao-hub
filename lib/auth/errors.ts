export class AuthError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    /** Optional machine-readable code for actionable client states. */
    public readonly code?: string
  ) {
    super(message)
    this.name = 'AuthError'
  }
}

export function handleAuthError(error: unknown): Response | null {
  if (error instanceof AuthError) {
    return Response.json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      { status: error.statusCode }
    )
  }
  return null
}
