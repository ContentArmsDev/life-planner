// Runs inside a web page that Clawd has opened. It numbers what can be pressed, so you and Clawd can both say "number three".
window.clawd = window.clawd || (() => {
  const CHOICES = 'a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=link], [role=tab], [role=menuitem], summary';
  let found = [];
  const seen = (e) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight * 2.5 && r.right > 0 && r.left < innerWidth && s.visibility !== 'hidden' && s.opacity !== '0';
  };
  const nameOf = (e) => (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.title || e.querySelector('img[alt]')?.alt || e.name || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const isField = (e) => /^(INPUT|TEXTAREA)$/.test(e.tagName) && !/^(submit|button|checkbox|radio|image)$/.test(e.type);

  const label = () => {
    document.getElementById('clawd-numbers')?.remove();
    const layer = document.createElement('div');
    layer.id = 'clawd-numbers';
    layer.style.cssText = 'position:absolute;left:0;top:0;z-index:2147483647;pointer-events:none';
    found.forEach((e, i) => {
      const r = e.getBoundingClientRect();
      const tag = document.createElement('span');
      tag.textContent = i + 1;
      tag.style.cssText = `position:absolute;left:${Math.max(0, r.left + scrollX)}px;top:${Math.max(0, r.top + scrollY)}px;padding:0 5px;border-radius:4px;background:#ff7d5c;color:#000;font:700 13px/18px sans-serif`;
      layer.append(tag);
    });
    document.body?.append(layer);
  };

  return {
    read() {
      const names = new Set();
      found = [...document.querySelectorAll(CHOICES)].filter(seen).filter((e) => {
        // A picture and its title often lead to the same place.
        const key = e.href ? e.href.split('#')[0] : null;
        if (!nameOf(e) || (key && names.has(key))) return false;
        if (key) names.add(key);
        return true;
      }).slice(0, 45);
      label();
      const links = found.map((e, i) => `[${i + 1}] ${isField(e) ? 'type here: ' : ''}${nameOf(e)}`).join('\n');
      const main = document.querySelector('main, article, [role=main]') ?? document.body;
      const words = main.innerText.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 2500);
      return `Things to press:\n${links}\n\nText:\n${words}`.slice(0, 5000);
    },
    /** Brings a numbered thing into view and says where it is, as a share of the screen. */
    find(number) {
      const e = found[number - 1];
      if (!e?.isConnected) return null;
      e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect();
      return `${(r.left + r.width / 2) / innerWidth} ${(r.top + Math.min(r.height / 2, 40)) / innerHeight}`;
    },
    fill(number, text) {
      const e = found[number - 1];
      // Passwords are for you to type.
      if (!e || !isField(e) || e.type === 'password') return false;
      e.focus();
      const kind = e.tagName === 'INPUT' ? HTMLInputElement : HTMLTextAreaElement;
      Object.getOwnPropertyDescriptor(kind.prototype, 'value').set.call(e, text);
      e.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    },
    video: () => [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0],
    play() {
      const v = this.video();
      void v?.play();
      return !!v;
    },
    /** Full screen needs a real touch, so this waits for the one that is about to come. */
    fullscreen() {
      const v = this.video();
      if (!v) return null;
      v.scrollIntoView({ block: 'center' });
      addEventListener('touchend', (e) => { e.preventDefault(); e.stopImmediatePropagation(); void v.requestFullscreen(); }, { capture: true, once: true, passive: false });
      return '0.5 0.5';
    },
  };
})();
