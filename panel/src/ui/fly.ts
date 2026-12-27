// Starts from beUI send-button (beui.dev, MIT), taken 28 December 2026
import { move } from '../lib/motion';
import { stage } from './stage';

const FLIGHT_MS = 420;
/** Far enough away for the button to say what happened */
const AWAY_MS = 300;

/**
 * The star in a button leaves for the chat. The message has been written by then. Resolves when the button can say so:
 * once the star is away, or at once when it does not fly.
 */
export function flyStar(from: HTMLElement | null): Promise<void> {
  const star = from?.querySelector<HTMLElement>('.go');
  const host = from?.closest<HTMLElement>('.pp');
  const at = star?.getBoundingClientRect();
  if (!star || !host || !at?.width) return Promise.resolve();
  return new Promise((away) => {
    stage.run('signature', () => {
      const box = host.getBoundingClientRect();
      const left = at.left - box.left;
      const comet = document.createElement('span');
      comet.className = 'comet';
      comet.ariaHidden = 'true';
      Object.assign(comet.style, { left: `${left}px`, top: `${at.top - box.top}px` });
      comet.append(star.cloneNode(true));
      const flight = move(comet, [{ transform: 'none' }, { transform: 'translateX(7px)', offset: 0.28, easing: 'cubic-bezier(.6,0,.9,.4)' }, { transform: `translateX(${-left - 110}px)` }], FLIGHT_MS);
      if (!flight) { away(); return null; }
      host.append(comet);
      star.style.opacity = '0';
      const over = () => { star.style.opacity = ''; away(); };
      const timer = setTimeout(over, AWAY_MS);
      const ended = () => { clearTimeout(timer); comet.remove(); over(); };
      flight.finished.then(ended, ended);
      return flight;
    });
  });
}
