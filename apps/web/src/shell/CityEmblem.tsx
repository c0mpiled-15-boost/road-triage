/**
 * The emblem of 潮見野市, a fictional city: し for Shiomino, the morning sun over the sea (見)
 * and the tide (潮). Drawn for this demo; not modelled on any real municipal emblem.
 */
export function CityEmblem({ size = 32 }: { size?: number }) {
  return (
    <svg className="emblem" width={size} height={size} viewBox="0 0 64 64" role="img">
      <title>潮見野市 市章</title>
      <circle cx="32" cy="32" r="31" fill="#1d3557" />
      <circle cx="32" cy="32" r="27.2" fill="none" stroke="#f1f4f8" strokeWidth="1.4" />
      <circle cx="41.5" cy="20" r="4.4" fill="#e9b949" />
      <path
        d="M24.5 13.5V30.5c0 7.6 5.4 11.4 13 9.6"
        fill="none"
        stroke="#f1f4f8"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M14.5 47c3-2.4 6-2.4 9 0s6 2.4 9 0 6-2.4 9 0 6 2.4 9 0"
        fill="none"
        stroke="#f1f4f8"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M19 52c2.6-1.9 5.2-1.9 7.8 0s5.2 1.9 7.8 0 5.2-1.9 7.8 0"
        fill="none"
        stroke="#f1f4f8"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity=".75"
      />
    </svg>
  );
}
