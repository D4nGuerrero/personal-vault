/** Matches --dur-base in global.css. */
export const EXIT_MS = 180;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export function exitDelay(ms = EXIT_MS): number {
  return prefersReducedMotion() ? 0 : ms;
}
