// Pevný „dnešok" pre testy. Seed aj appka stavajú dáta v aktuálnom mesiaci a golden
// snapshot obsahuje týždne mesiaca — bez pevného dátumu by test padal podľa toho,
// ako sa v danom mesiaci rozložia týždne (december 2026 ≠ november 2026).
// Prepísať: FINTB_NOW=2027-03-10T12:00:00 npm test
const RealDate = globalThis.Date;
export const NOW = new RealDate(process.env.FINTB_NOW || '2026-11-18T12:00:00').getTime();

export class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(NOW); else super(...a); }
  static now() { return NOW; }
}
globalThis.Date = FixedDate;
