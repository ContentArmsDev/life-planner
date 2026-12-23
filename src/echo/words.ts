const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const PAST = ['', 'five', 'ten', 'a quarter', 'twenty', 'twenty-five', 'half'];

/** The time as people say it, to the nearest five minutes: "twenty to four". */
export function timeInWords(d: Date): { lead: string; hour: string } {
  const five = Math.round((d.getMinutes() + d.getSeconds() / 60) / 5);
  const hour = (n: number) => HOURS[n % 12]!;
  const h = d.getHours();
  if (five === 0 || five === 12) {
    const at = five ? h + 1 : h;
    return at % 24 === 0 ? { lead: 'it’s', hour: 'midnight' } : at === 12 ? { lead: 'it’s', hour: 'midday' } : { lead: 'it’s', hour: `${hour(at)} o’clock` };
  }
  return five <= 6 ? { lead: `${PAST[five]} past`, hour: hour(h) } : { lead: `${PAST[12 - five]} to`, hour: hour(h + 1) };
}

export const partOfDay = (hour: number) => (hour < 5 ? 'at night' : hour < 12 ? 'in the morning' : hour < 18 ? 'in the afternoon' : hour < 22 ? 'in the evening' : 'at night');
