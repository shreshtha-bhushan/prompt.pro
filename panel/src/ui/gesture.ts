/** A finger starts out captured by what it touched. Taking it over reports a loss there, which is not the end of the gesture. */
export const isHandover = (e: Event, taker: Element) => e.type === 'lostpointercapture' && e.target !== taker;
export const ENDS = ['pointerup', 'pointercancel', 'lostpointercapture'] as const;

/** Listeners that go away together */
export function listen(el: EventTarget) {
  const stop = new AbortController();
  return {
    on<E extends Event>(type: string, handler: (e: E) => void, options: AddEventListenerOptions = {}) {
      el.addEventListener(type, handler as EventListener, { ...options, signal: stop.signal });
    },
    stop: () => stop.abort()
  };
}
