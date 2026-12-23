import { useEffect, useState } from 'react';

/** How long each clip runs, in milliseconds. Animations are from https://codechrisb.github.io/MyClawd/ */
const CLIPS = {
  ask: [['loop', 2400], ['loop-2', 3000], ['loop-3', 3200], ['loop-4', 3400]],
  done: [['loop', 3600], ['loop-2', 3900]],
  hello: [['loop', 2500], ['loop-2', 2200]],
  offline: [['loop', 4400], ['loop-2', 4400]],
  thinking: [['loop', 5500], ['loop-2', 4000], ['loop-3', 3700], ['loop-4', 5000], ['loop-5', 5000], ['loop-6', 5000]],
  'voice-input': [['loop', 4400], ['loop-2', 5200]],
  celebrate: [['loop', 3700], ['loop-2', 3600], ['loop-3', 4500]],
  idle: [['loop', 5000], ['loop-2', 5000], ['loop-3', 5000], ['loop-4', 5000]],
  'idle-coffee': [['loop', 3200], ['loop-2', 2900], ['loop-3', 3400]],
  'idle-doze': [['loop', 3600]],
  'idle-look': [['loop', 2600]],
  'idle-yawn': [['loop', 1200]],
  login: [['loop', 3200], ['loop-2', 3200]],
} satisfies Record<string, [string, number][]>;

export type Mood = keyof typeof CLIPS;

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

/** `alone` crops away the prop panel beside Clawd. */
export function Clawd({ mood, alone = false, scale = 1 }: { mood: Mood; alone?: boolean; scale?: number }) {
  const [clip, setClip] = useState('loop');
  const [still, setStill] = useState(reduced.matches);

  useEffect(() => {
    const update = () => setStill(reduced.matches);
    reduced.addEventListener('change', update);
    return () => reduced.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (still) return;
    let timer: ReturnType<typeof setTimeout>;
    const play = ([name, length]: [string, number]) => {
      setClip(name);
      timer = setTimeout(() => {
        const clips = CLIPS[mood] as [string, number][];
        play(clips[Math.floor(Math.random() * clips.length)]!);
      }, length);
    };
    play(CLIPS[mood][0] as [string, number]);
    return () => clearTimeout(timer);
  }, [mood, still]);

  return (
    <span className={alone ? 'clawd' : 'clawd whole'} style={{ width: (alone ? 80 : 192) * scale, height: alone ? 64 * scale : undefined }} aria-hidden="true">
      <img src={`./clawd/${mood}/${still ? 'still.png' : `${clip}.gif`}`} alt="" width={192 * scale} height={64 * scale} />
    </span>
  );
}
