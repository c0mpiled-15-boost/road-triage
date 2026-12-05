/** Line icons from the Mock desk (mock/app.ts), drawn on a 24px grid. */
const paths = {
  inbox: (
    <>
      <path d="m3 14 4-9h10l4 9v5H3z" />
      <path d="M3 14h5l2 3h4l2-3h5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M7 3v4m10-4v4M4 10h16m-12 4h3" />
    </>
  ),
  rules: (
    <>
      <path d="M8 4H5v17h14V4h-3" />
      <rect x="8" y="2.5" width="8" height="4" rx="1" />
      <path d="m8 13 3 3 5-6" />
    </>
  ),
  compose: (
    <>
      <path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
      <path d="m17.5 3.5 3 3L12 15l-4 1 1-4z" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  bell: <path d="M5 16h14l-2-3V9a5 5 0 0 0-10 0v4zM10 20h4" />,
  ticket: (
    <>
      <path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z" />
      <path d="M14 6v2m0 3v2m0 3v2" />
    </>
  ),
  phone: <path d="m6 3 3 4-2 3c2 3 4 5 7 7l3-2 4 3c-1 3-3 4-6 3C8 18 3 12 2.5 6z" />,
  location: (
    <>
      <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0z" />
      <circle cx="12" cy="10" r="2" />
    </>
  ),
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
