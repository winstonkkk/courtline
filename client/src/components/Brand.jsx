/*
 * client/src/components/Brand.jsx
 * The Courtline mark: a one-leg orienteering course (start triangle, leg and control circle).
 */
export function BrandMark({ className = 'brand__mark', title }) {
  return (
    <svg className={className} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-hidden={title ? undefined : 'true'}>
      {title && <title>{title}</title>}
      {/* A one-leg orienteering course: start triangle, purple leg, control circle. */}
      <path d="M10 50 25 24 40 50Z" fill="none" stroke="var(--court)" strokeWidth="4.5" strokeLinejoin="round" />
      <path d="M31 27 43 20" stroke="var(--court)" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="47" cy="17" r="11" fill="none" stroke="var(--court)" strokeWidth="4.5" />
    </svg>
  );
}
