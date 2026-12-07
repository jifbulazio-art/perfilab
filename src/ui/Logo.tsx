/** Sección de un perfil ranurado 40×40: cuatro ranuras, alma en X y agujero central. */
export const PROFILE_OUTLINE = 'M7 3H13V7.5H19V3H25A4 4 0 0 1 29 7V13H24.5V19H29V25A4 4 0 0 1 25 29H19V24.5H13V29H7A4 4 0 0 1 3 25V19H7.5V13H3V7A4 4 0 0 1 7 3Z';

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
      <path d={PROFILE_OUTLINE} />
      <path d="M7.5 7.5L13.2 13.2M24.5 7.5L18.8 13.2M7.5 24.5L13.2 18.8M24.5 24.5L18.8 18.8" strokeLinecap="round" />
      <circle cx="16" cy="16" r="2.4" />
    </svg>
  );
}
