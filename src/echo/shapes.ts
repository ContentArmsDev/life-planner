/** The shapes some clock faces are built from. */

/** Digits seven dots high, and a colon. */
export const DOTS: Record<string, string[]> = {
  0: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '...#.', '..#..', '..#..', '..#..'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ':': ['.', '.', '#', '.', '#', '.', '.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

/** Each segment of an LED digit, 56 wide and 110 high, with a hair's gap between them. */
export const SEGMENTS = {
  shape: {
    a: '7,0 49,0 41,11 15,11', b: '51,2 56,7 56,49 51,53 45,47 45,13', c: '51,57 56,61 56,103 51,108 45,97 45,63', d: '15,99 41,99 49,110 7,110',
    e: '5,57 11,63 11,97 5,108 0,103 0,61', f: '5,2 11,13 11,47 5,53 0,49 0,7', g: '8,55 14,49.5 42,49.5 48,55 42,60.5 14,60.5',
  },
  lit: { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' } as Record<string, string>,
};

export const LETTERS = ['ITLISASAMPM', 'ACQUARTERDC', 'TWENTYFIVEX', 'HALFSTENFTO', 'PASTERUNINE', 'ONESIXTHREE', 'FOURFIVETWO', 'EIGHTELEVEN', 'SEVENTWELVE', 'TENSEOCLOCK'];
/** Row, first letter and length of each word in the square. */
const HOURS = [[8, 5, 6], [5, 0, 3], [6, 8, 3], [5, 6, 5], [6, 0, 4], [6, 4, 4], [5, 3, 3], [8, 0, 5], [7, 0, 5], [4, 7, 4], [9, 0, 3], [7, 5, 6]] as const;
const [A, QUARTER, TWENTY, FIVE, HALF, TEN, TO, PAST, OCLOCK] = [[1, 0, 1], [1, 2, 7], [2, 0, 6], [2, 6, 4], [3, 0, 4], [3, 5, 3], [3, 9, 2], [4, 0, 4], [9, 5, 6]] as const;
const MINUTES = [[OCLOCK], [FIVE], [TEN], [A, QUARTER], [TWENTY], [TWENTY, FIVE], [HALF], [TWENTY, FIVE], [TWENTY], [A, QUARTER], [TEN], [FIVE]] as const;

/** Which letters of the square to light, to the last five minutes. */
export function litLetters(hour: number, minute: number): Set<number> {
  const five = Math.floor(minute / 5);
  const words = [[0, 0, 2], [0, 3, 2], ...MINUTES[five]!, ...(five ? [five > 6 ? TO : PAST] : []), HOURS[(hour + (five > 6 ? 1 : 0)) % 12]!];
  return new Set(words.flatMap(([row, from, length]) => Array.from({ length: length! }, (_, i) => row! * 11 + from! + i)));
}
