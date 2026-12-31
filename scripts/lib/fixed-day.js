/** Moves this process's clock, so that it is FIXED_DAY when it starts. For pictures that must be the same every day. */
const start = Date.parse(process.env.FIXED_DAY); const Real = Date;
// Every process gets the same distance, also when it starts later
const ahead = Number(process.env.FIXED_AHEAD ??= String(start - Real.now()));
const now = () => Real.now() + ahead;
globalThis.Date = new Proxy(Real, {
  construct: (_, a, as) => Reflect.construct(Real, a.length ? a : [now()], as === globalThis.Date ? Real : as),
  apply: () => new Real(now()).toString(),
  get: (_, name) => (name === 'now' ? now : Real[name])
});
