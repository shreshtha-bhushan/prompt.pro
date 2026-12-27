/** The dashboard's star. It is a still picture, and the panel does its whole job with it. */
export function Star({ place, gone }: { place: 'home' | 'upgrade' | 'welcome'; gone?: boolean }) {
  return <div className={`heat ${place}${gone ? ' gone' : ''}`} aria-hidden="true"><div /></div>;
}
