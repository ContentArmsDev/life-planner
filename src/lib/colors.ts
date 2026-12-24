/** Colours for things in the plan. Each has a bright face, a lighter top edge, a darker side, and a stronger shade for the ground of the meadow. */
export const COLORS = {
  blue: { name: 'Blue', face: '#8cc6ff', lip: '#d3eaff', side: '#35679f', ground: '#4f9fe8' },
  teal: { name: 'Teal', face: '#6fe0d6', lip: '#cdf8f3', side: '#1f7f78', ground: '#28b3a8' },
  green: { name: 'Green', face: '#8fe08a', lip: '#dbf9d6', side: '#3d8a48', ground: '#b4f07a' },
  yellow: { name: 'Yellow', face: '#ffd84f', lip: '#fff0b5', side: '#9a7410', ground: '#f0c829' },
  orange: { name: 'Orange', face: '#ffab66', lip: '#ffdfc2', side: '#a9561a', ground: '#f08a35' },
  red: { name: 'Red', face: '#ff8f85', lip: '#ffd5d0', side: '#a83a34', ground: '#e2554c' },
  pink: { name: 'Pink', face: '#ff9fc4', lip: '#ffdcea', side: '#a8406f', ground: '#f2689f' },
  purple: { name: 'Purple', face: '#c9a6ff', lip: '#eadcff', side: '#6f45b0', ground: '#9b6cf0' },
} as const;

export type Color = keyof typeof COLORS;
export const COLOR_NAMES = Object.keys(COLORS) as Color[];
export const isColor = (c: unknown): c is Color => typeof c === 'string' && Object.hasOwn(COLORS, c);

/** Everyday things get a colour that suits them. */
const SUITS: [RegExp, Color][] = [
  [/\b(?:dentist|doctors?|gp|hospital|clinic|optician|vet|therapy|physio|appointment|medicine|prescription)\b/i, 'red'],
  [/\b(?:gym|run|running|swim|swimming|yoga|football|tennis|cycling|workout|exercise|training)\b/i, 'orange'],
  [/\b(?:walk|dogs?|garden|gardening|plants?|lawn|hike|park|allotment)\b/i, 'green'],
  [/\b(?:work|shift|office|meeting|standup|client|interview)\b/i, 'blue'],
  [/\b(?:school|college|uni|university|homework|essay|study|revision|revise|lecture|class|lesson|exam|course|read|reading)\b/i, 'purple'],
  [/\b(?:birthday|party|date|dinner|lunch|drinks|pub|wedding|friends?|family|mum|dad|anniversary)\b/i, 'pink'],
  [/\b(?:shop|shopping|groceries|clean|cleaning|laundry|washing|tidy|hoover|bins?|cook|cooking|ironing|dishes)\b/i, 'teal'],
  [/\b(?:pay|bills?|bank|tax|rent|budget|invoice|insurance)\b/i, 'yellow'],
];

/** The colour for a name when nobody chose one. The same name always gets the same one. */
export function autoColor(title: string): Color {
  const suits = SUITS.find(([words]) => words.test(title));
  if (suits) return suits[1];
  let n = 0;
  for (const c of title.trim().toLowerCase()) n = (n * 31 + c.codePointAt(0)!) >>> 0;
  return COLOR_NAMES[((n ^ (n >>> 15)) >>> 0) % COLOR_NAMES.length]!;
}

export const colorOf = (x: { title: string; color?: string | null }): Color => (isColor(x.color) ? x.color : autoColor(x.title));
