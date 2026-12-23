import { expect, it } from 'vitest';
import { forSpeaking, piecesOf } from '../src/lib/spoken';

it('says times the way people do', () => {
  expect(forSpeaking('Gym at 09:00, lunch 12:00, dentist 14:30 to 15:05. **Done** 🎉')).toBe('Gym at 9 am, lunch midday, dentist 2:30 pm to 3:05 pm. Done');
  expect(forSpeaking('See you at 2:30 pm')).toBe('See you at 2:30 pm');
});

it('keeps a normal reply whole, and splits a long one without losing words', () => {
  expect(piecesOf('Hi! That sounds like a lovely plan. Shall we start at 10:00?')).toEqual(['Hi! That sounds like a lovely plan. Shall we start at 10 am?']);
  const long = `${'One two three. '.repeat(80)}${'four five, '.repeat(120)}end.`;
  const pieces = piecesOf(long);
  expect(pieces.every((p) => p.length <= 500)).toBe(true);
  expect(pieces.join(' ')).toBe(long);
  expect(piecesOf('  ')).toEqual([]);
});
