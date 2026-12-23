import { calm } from './World';

/** Knocks a few pixels off a button when it is pressed, in the button's own colours. */
export function crumble(e: MouseEvent) {
  const button = (e.target as Element).closest?.('button');
  if (!button || calm.matches) return;
  const style = getComputedStyle(button);
  const colours = ['--face', '--lip', '--side'].map((name) => style.getPropertyValue(name));
  if (style.getPropertyValue('--block').trim() !== '1') return;
  const box = button.getBoundingClientRect();
  for (let i = 0; i < 10; i++) {
    const right = i % 2 === 1;
    const x = right ? box.right - 6 : box.left;
    const y = box.top + Math.random() * box.height * 0.7;
    const out = (right ? 1 : -1) * (10 + Math.random() * 26);
    const crumb = document.createElement('span');
    crumb.className = 'crumb';
    crumb.style.background = colours[i % 3]!;
    // A press inside a dialog has to be drawn inside it, because dialogs are above everything else.
    (button.closest('dialog[open]') ?? document.body).append(crumb);
    crumb.animate([
      { transform: `translate(${x}px, ${y}px)` },
      { transform: `translate(${x + out * 0.6}px, ${y - 14 - Math.random() * 16}px)`, offset: 0.35, easing: 'ease-in' },
      { transform: `translate(${x + out}px, ${y + 34}px)`, opacity: 0.2 },
    ], { duration: 420 + Math.random() * 180, easing: 'ease-out' }).finished.finally(() => crumb.remove());
  }
}
