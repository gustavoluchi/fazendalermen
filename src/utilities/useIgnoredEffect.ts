'use client'
import { type DependencyList, type EffectCallback, useEffect, useRef } from 'react'

/**
 * useIgnoredEffect
 * @param effect - The effect callback function
 * @param triggerDeps - Dependencies that will trigger the effect when changed
 * @param ignoredDeps - Dependencies that will update their references but not trigger the effect
 */
export function useIgnoredEffect(
  effect: EffectCallback,
  triggerDeps: DependencyList,
  ignoredDeps: DependencyList,
) {
  const ignoredDepsRef = useRef(ignoredDeps)

  // Update ref when ignoredDeps change, but do not trigger the effect
  useEffect(() => {
    ignoredDepsRef.current = ignoredDeps
    // biome-ignore lint/correctness/useExhaustiveDependencies: Dynamic dependency list is intentionally forwarded by this hook
  }, ignoredDeps)

  // biome-ignore lint/correctness/useExhaustiveDependencies: Dynamic trigger dependency list is intentionally forwarded by this hook
  useEffect(effect, triggerDeps)
}
