export function localDay(now: number, offset = 0) {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate() + offset;
  const start = new Date(year, month, day);
  const end = new Date(year, month, day + 1);
  const label = [start.getFullYear(), start.getMonth() + 1, start.getDate()].map(String);
  return { start: start.getTime(), end: end.getTime(), day: label[0] + '-' + label[1]?.padStart(2, '0') + '-' + label[2]?.padStart(2, '0') };
}
