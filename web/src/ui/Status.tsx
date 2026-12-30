// Starts from beUI status-icon (beui.dev, MIT), taken 28 December 2026
export type State = '' | 'busy' | 'ok' | 'bad';

/** A turning arc that closes into a ring, then draws its mark. */
export function Status({ state, size = 18 }: { state: State; size?: number }) {
  return (
    <svg className="st" data-s={state} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" pathLength="1" />
      <path className="k" pathLength="1" d="m7.6 12.4 3 3 5.8-6.2" />
      <path className="b" pathLength="1" d="M12 7.2v6.2" />
      <path className="b" pathLength="1" d="M12 16.7v.01" />
    </svg>
  );
}
