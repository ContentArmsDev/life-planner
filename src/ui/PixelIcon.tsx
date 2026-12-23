/** Pixel icons, one character for each pixel. */
const ICONS = {
  today: ['....x....', '.x.....x.', '...xxx...', '..xxxxx..', 'x.xxxxx.x', '..xxxxx..', '...xxx...', '.x.....x.', '....x....'],
  projects: ['.........', '.xx...xx.', 'xxxx.xxxx', '.xxx.xxx.', '..xxxxx..', '....x....', '....x....', '....x....', '.xxxxxxx.'],
  timetable: ['xxxxxxxxx', '.........', 'xxxx.xxxx', '.........', 'xx.xxxxxx', '.........', 'xxxxxx.xx', '.........', 'xxxxxxxxx'],
  clawd: ['.xxxxxxx.', 'xxxxxxxxx', 'xxxxxxxxx', 'x.xx.xx.x', 'xxxxxxxxx', '.xxxxxxx.', '..xx.....', '..x......', '.........'],
  about: ['...xxx...', '..xxxxx..', '..xxxxx..', '...xxx...', '.........', '..xxxxx..', '.xxxxxxx.', '.xxxxxxx.', '.........'],
  talk: ['...xxx...', '...xxx...', '...xxx...', '.x.xxx.x.', '.x.xxx.x.', '.x.....x.', '..xxxxx..', '....x....', '..xxxxx..'],
};

export function PixelIcon({ name, size = 27 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg viewBox="0 0 9 9" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      <path fill="currentColor" d={ICONS[name].flatMap((row, y) => [...row].map((c, x) => (c === 'x' ? `M${x} ${y}h1v1h-1z` : ''))).join('')} />
    </svg>
  );
}
