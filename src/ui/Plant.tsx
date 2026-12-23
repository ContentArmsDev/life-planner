import { useEffect, useRef } from 'react';
import { drawPlant } from '../lib/scene';
import { calm, seconds } from './World';

const W = 44;
const H = 76;

/** A project's plant. It grows into view, and again by a leaf whenever a step is done. */
export function Plant({ id, steps, done, finished, scale = 3 }: { id: string; steps: number; done: number; finished: boolean; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const born = useRef(seconds() + Math.random() * 0.3);
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    let timer = 0;
    const draw = () => {
      const age = seconds() - born.current;
      const reveal = calm.matches ? 1 : 1 - (1 - Math.min(1, Math.max(0, age / 1.1))) ** 3;
      ctx.clearRect(0, 0, W, H);
      drawPlant(ctx, id, W / 2 - 1, H, steps, done, finished, reveal, calm.matches ? 0 : Math.sin(seconds() * 1.2 + born.current * 9) * 2);
      if (!calm.matches) timer = window.setTimeout(() => requestAnimationFrame(draw), reveal < 1 ? 30 : 160);
    };
    draw();
    return () => clearTimeout(timer);
  }, [id, steps, done, finished]);
  return <canvas ref={ref} className="plant" width={W} height={H} style={{ width: W * scale, height: H * scale }} aria-hidden="true" />;
}
