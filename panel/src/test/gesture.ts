import { act } from '@testing-library/react';

type Point = [x: number, y: number];
/** A finger or a mouse. jsdom has no layout, so tests give the sizes with `size`. */
export function finger(el: Element, { id = 1, type = 'touch' } = {}) {
  let t = 1000;
  let at: Point = [0, 0];
  const send = (name: string, [x, y]: Point, target: Element = el) => {
    const e = new MouseEvent(name, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperties(e, { pointerId: { value: id }, pointerType: { value: type }, timeStamp: { value: t } });
    act(() => { target.dispatchEvent(e); });
    return e;
  };
  return {
    down(x: number, y = 0) { at = [x, y]; send('pointerdown', at); return this; },
    /** In small steps, over `ms` */
    move(x: number, y = at[1], ms = 300) {
      const from = at;
      const steps = 10;
      for (let i = 1; i <= steps; i++) { t += ms / steps; at = [from[0] + ((x - from[0]) * i) / steps, from[1] + ((y - from[1]) * i) / steps]; send('pointermove', at); }
      return this;
    },
    rest(ms = 200) { t += ms; return this; },
    /** What the browser reports on the child when the gesture takes the pointer over */
    handover(child: Element) { send('lostpointercapture', at, child); return this; },
    up() { send('pointerup', at); return this; },
    cancel() { send('pointercancel', at); return this; }
  };
}

export function size(el: Element, width: number, height: number, left = 0, top = 0) {
  Object.defineProperties(el, {
    clientWidth: { value: width, configurable: true }, clientHeight: { value: height, configurable: true },
    offsetWidth: { value: width, configurable: true }, offsetHeight: { value: height, configurable: true }
  });
  el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} });
}
