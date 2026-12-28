import { cache } from 'react'
import { auth0 } from '@/lib/auth0'
import { prisma } from '@/lib/prisma'
import type { User } from '@prisma/client'

/**
 * Returns the Auth0 session, or null if unauthenticated.
 * Pages are already protected by middleware, but server actions should re-check.
 */
export async function getSession() {
  return auth0.getSession()
}

/**
 * Returns the local User row for the current session, creating/updating it from
 * the Auth0 profile on first sight. Throws if there is no session.
 */
export const getCurrentUser = cache(async (): Promise<User> => {
  const session = await auth0.getSession()
  if (!session?.user) {
    throw new Error('Not authenticated')
  }

  const { sub } = session.user
  const email = session.user.email ?? ''
  const name = session.user.name ?? null

  // This runs on every page render and every Server Action. Reading first
  // keeps the common case to one SELECT; the write only happens on first
  // sight or when the Auth0 profile actually changed.
  const existing = await prisma.user.findUnique({ where: { auth0Sub: sub } })
  if (existing && existing.email === email && existing.name === name) return existing

  return prisma.user.upsert({
    where: { auth0Sub: sub },
    update: { email, name },
    create: { auth0Sub: sub, email, name },
  })
})

/** Throws unless there is a valid session. Use to guard server actions. */
export async function requireUser(): Promise<User> {
  return getCurrentUser()
}
