/** 12.333 ft -> 12'4" (architectural feet and inches). */
export function ftIn(ft: number): string {
  const totalIn = Math.round(ft * 12);
  const f = Math.floor(totalIn / 12);
  const i = totalIn % 12;
  return `${f}'${i}"`;
}
