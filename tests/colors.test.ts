import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { autoColor, COLOR_NAMES, COLORS, colorOf } from '../src/lib/colors';

it('gives different things different colours, and the same thing the same one', () => {
  expect(new Set(['Edit robot', 'Edit the echo', 'Dog walk'].map(autoColor)).size).toBe(3);
  expect(autoColor('Edit Robot ')).toBe(autoColor('edit robot'));
  expect(new Set(Array.from({ length: 60 }, (_, i) => autoColor(`Thing ${i}`))).size).toBe(COLOR_NAMES.length);
  expect([autoColor('Dentist'), colorOf({ title: 'Dentist', color: 'teal' }), colorOf({ title: 'Dentist', color: 'nope' })]).toEqual(['red', 'teal', 'red']);
});

it('has the same colours in the stylesheet', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  for (const c of COLOR_NAMES) expect(css).toContain(`.c-${c}.c-${c} { --c: ${COLORS[c].face}; --face: ${COLORS[c].face}; --lip: ${COLORS[c].lip}; --side: ${COLORS[c].side}; }`);
});
