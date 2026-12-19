export function isDestructiveSeedAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NODE_ENV !== 'production' || env.ALLOW_DESTRUCTIVE_SEED === 'true'
}

export function isFirstUserAdminAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NODE_ENV !== 'production' || env.ALLOW_FIRST_USER_ADMIN === 'true'
}
