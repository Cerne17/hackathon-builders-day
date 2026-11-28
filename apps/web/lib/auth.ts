/**
 * Guard for operator-only routes. Returns a `Response` to send back when the
 * caller is not allowed, or `null` to go on.
 *
 * TODO(#12): replace with the Better Auth session check (role `operador`).
 * Until auth lands this placeholder lets every request through, so the
 * operator routes are effectively public in previews.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function exigirOperador(req: Request): Promise<Response | null> {
  return null;
}
