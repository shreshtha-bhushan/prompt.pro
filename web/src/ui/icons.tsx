/** The icons: one weight, one colour. */
const PATHS = {
  home: <><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/></>,
  history: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
  library: <><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></>,
  context: <><path d="M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></>,
  down: <><path d="m7 9.500 5 5 5-5"/></>,
  load: <><path d="M12 4.500v10.500M7.500 11l4.500 4.500 4.500-4.500M5.500 19.500h13"/></>,
  updown: <><path d="m7.500 9.500 4.500-4.500 4.500 4.500M7.500 14.500l4.500 4.500 4.500-4.500"/></>,
  next: <><path d="m9.500 6 6 6-6 6"/></>,
  back: <><path d="m14.500 6-6 6 6 6"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  again: <><path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300L20 9.500M20 4v5.500h-5.500"/></>,
  x: <><path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/></>,
  find: <><circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/></>,
  ok: <><path d="m5 12.500 4.500 4.500L19 7.500"/></>,
  more: <><g fill="currentColor" stroke="none"><circle cx="5.500" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="18.500" cy="12" r="1.600"/></g></>,
  copy: <><rect x="8.500" y="8.500" width="12" height="12" rx="3"/><path d="M5 15.500A2 2 0 0 1 3.500 13.500v-7a3 3 0 0 1 3-3h7a2 2 0 0 1 2 1.500"/></>,
  save: <><path d="M6.500 4h11v16L12 16l-5.500 4z"/></>,
  saved: <><path fill="currentColor" d="M6.500 4h11v16L12 16l-5.500 4z"/></>,
  person: <><circle cx="12" cy="8.5" r="3.5"/><path d="M5.5 19.500c.8-3.500 3.300-5 6.500-5s5.700 1.500 6.500 5"/></>,
  bin: <><path className="lid" d="M4 6.500h16M9 6.500V4h6v2.500"/><path d="M6.500 6.500 7.500 20h9l1-13.500"/></>,
  pen: <><path d="m5 19 1-4L16.500 4.500l3 3L9 18z"/></>,
  lock: <><rect x="5.500" y="11" width="13" height="9" rx="2.500"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/></>,
  out: <><path d="M8 16 17 7M9.500 7H17v7.500"/></>,
  // the dashboard's
  studio: <><path d="M20 13.500V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5.500"/><path d="m9 15 .8-3.600L18.500 2.700l2.800 2.800-8.700 8.700z"/></>,
  analytics: <><path d="M4 20V11M10 20V4M16 20v-6M21 20H3"/></>,
  bar: <><rect x="3" y="4.500" width="18" height="15" rx="3.500"/><path d="M9.500 4.500v15"/></>,
  insp: <><rect x="3" y="4.500" width="18" height="15" rx="3.500"/><path d="M14.500 4.500v15"/></>,
  filter: <><path d="M4 7h16M7 12h10M10 17h4"/></>,
  gear: <><path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/></>,
  card: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/></>,
  help: <><circle cx="12" cy="12" r="9.500"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.600 2.200c-.8.400-1.100.9-1.100 1.800M12 16.700v.01"/></>,
  leave: <><path d="M10 4H6.500A2.500 2.500 0 0 0 4 6.500v11A2.500 2.500 0 0 0 6.500 20H10M15.500 8l4 4-4 4M19 12H9.500"/></>
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{PATHS[name]}</svg>;
}

/** Our star: the shape of assets/brand/mark-white.svg, filling the box */
export function Mark({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 2C16 12.5 21.833 16 30 16C21.833 16 16 19.5 16 30C16 19.5 10.167 16 2 16C10.167 16 16 12.5 16 2Z" />
    </svg>
  );
}
