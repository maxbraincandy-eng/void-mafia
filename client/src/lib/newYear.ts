/**
 * New Year in classic Mafia: from 11 December to 14 January inclusive, Tbilisi time.
 *
 * Decides the decoration and whether Santa Claus is offered. The server keeps its own copy for dealing roles
 * (server/src/services/newYear.ts); keep the two dates in step.
 */
export function isMafiaNewYear(now: number = Date.now()): boolean {
  const d = new Date(now + 4 * 3600_000);
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return (month === 12 && day >= 11) || (month === 1 && day <= 14);
}
