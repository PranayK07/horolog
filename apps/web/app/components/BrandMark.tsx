export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="13" fill="#7140e4" />
      <path d="M32 20a12 12 0 1 1-12-12" stroke="white" strokeWidth="3.2" strokeLinecap="round" />
      <path d="m14.8 16.3 5.2 4.3L29 10" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="29" cy="10" r="3.25" fill="#FFC682" />
    </svg>
  );
}
