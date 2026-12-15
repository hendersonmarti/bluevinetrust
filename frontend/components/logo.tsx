/** Two vine leaves growing from a stem, drawn so they also read as a "B". */
export const Logo = ({ className = "", light }: { className?: string; light?: boolean }) => (
  <span className={`flex w-fit items-center gap-2 ${className}`}>
    <svg viewBox="0 0 24 24" className={`size-7 ${light ? "text-white" : "text-brand"}`} aria-hidden>
      <path d="M5 22V2M5 11.500C5 6 9 2.500 17 2.500 17 8.500 13 11.500 5 11.500ZM5 21.500c0-5.500 5-8.500 14.500-8.500 0 5.800-5 8.500-14.500 8.500Z" fill="currentColor" stroke="currentColor" strokeWidth="1.800" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
    <span className={`text-[17px] font-semibold tracking-tight ${light ? "text-white" : "text-ink"}`}>Bluevine Trust</span>
  </span>
);
