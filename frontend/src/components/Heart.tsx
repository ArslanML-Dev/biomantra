// A heart that fills like water when a report is followed.
export default function Heart({ full }: { full: boolean }) {
  return (
    <svg className={full ? "heart full" : "heart"} viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <clipPath id="heart"><path d="M12 20.5C5.500 16 3 12.600 3 9a4.700 4.700 0 0 1 9-2 4.700 4.700 0 0 1 9 2c0 3.600-2.500 7-9 11.500z" /></clipPath>
      <g clipPath="url(#heart)"><path className="water" d="M-24 4q6-3 12 0t12 0 12 0 12 0 12 0 12 0V30H-24z" /></g>
      <path d="M12 20.5C5.500 16 3 12.600 3 9a4.700 4.700 0 0 1 9-2 4.700 4.700 0 0 1 9 2c0 3.600-2.500 7-9 11.500z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
