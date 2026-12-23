/** Fills in what the Echo Show's web engine may lack. How new it is depends on the Android image, and it can't be updated there. */
const add = (to: object, name: string, value: unknown) => {
  if (!(name in to)) Object.defineProperty(to, name, { value, configurable: true, writable: true });
};

add(crypto, 'randomUUID', () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64;
  b[8] = (b[8]! & 63) | 128;
  return [...b].map((n, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + n.toString(16).padStart(2, '0')).join('');
});
function at<T>(this: ArrayLike<T>, n: number) { return this[n < 0 ? this.length + n : n]; }
add(Array.prototype, 'at', at);
add(String.prototype, 'at', at);
add(Array.prototype, 'findLast', function <T>(this: T[], f: (v: T, i: number, all: T[]) => boolean) {
  for (let i = this.length - 1; i >= 0; i--) if (f(this[i]!, i, this)) return this[i];
  return undefined;
});
add(Object, 'hasOwn', (o: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(o, key));
add(URL, 'canParse', (url: string, base?: string) => { try { return !!new URL(url, base); } catch { return false; } });
