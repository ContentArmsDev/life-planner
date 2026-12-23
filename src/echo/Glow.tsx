import { useEffect, useRef, useState } from 'react';
import { voiceLevel } from '../lib/natural';
import type { Phase } from './useAssistant';

/*
 * The light along the bottom while Clawd listens, thinks and talks. It is drawn very small and stretched, which is what
 * makes it soft, and keeps it cheap enough for the Echo Show. Nothing is drawn while it is dark.
 */
const VERTEX = 'attribute vec2 at; varying vec2 p; void main() { p = at * .5 + .5; gl_Position = vec4(at, 0., 1.); }';
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 p;
uniform float t, loud, open, listening, thinking, talking, bright;
uniform vec3 one, two, three;

float wave(float x, float f, float s) { return .5 + .5 * sin(x * f + t * s + 1.6 * sin(x * f * .45 - t * s * .7)); }
float bump(float x, float middle, float width) { float d = (x - middle) / width; return exp(-d * d); }
float light(float y, float height) { return exp(-2.1 * pow(y / max(height, .02), 1.5)); }

void main() {
  float d = abs(p.x - .5);
  // It opens from the middle.
  float reach = 1. - smoothstep(open * .85 - .32, open * .85, d);

  // Listening: three curtains that rise with your voice, highest in the middle.
  float rise = (.2 + .72 * loud) * (1. - d * .75);
  vec3 h = listening * rise * vec3(.5 + .6 * wave(p.x, 5., 1.3), .45 + .65 * wave(p.x + .3, 6.5, -1.7), .5 + .5 * wave(p.x + .7, 4., .9));
  // Thinking: two lights that pass each other, over a low third one.
  h += thinking * vec3(.08 + .36 * bump(p.x, .5 + .4 * sin(t * 2.1), .15), .08 + .36 * bump(p.x, .5 - .4 * sin(t * 2.1), .15), .12 + .05 * wave(p.x, 7., 2.));
  // Talking: ripples that leave the middle with each sound.
  float out1 = wave(d, 13., -5.), out2 = wave(d + .2, 9., -3.8);
  h += talking * (.13 + .34 * loud * (1. - d)) * vec3(.5 + .7 * out1, .5 + .7 * out2, .95);

  vec3 e = vec3(light(p.y, h.x), light(p.y, h.y), light(p.y, h.z)) * reach;
  // Which colour leads drifts along the edge.
  e *= vec3(.45 + .85 * wave(p.x, 4., .5), .45 + .85 * wave(p.x + .45, 4.6, -.6), .55 + .4 * wave(p.x + .8, 3.2, .4));
  float sum = e.x + e.y + e.z;
  // The strongest light wins, because an even mix of them all is grey.
  vec3 w = e * e * e + .0001;
  vec3 colour = (one * w.x + two * w.y + three * w.z) / (w.x + w.y + w.z);
  // A brighter line right at the edge.
  float edge = exp(-p.y * 34.) * reach * (.35 + .5 * loud);
  colour = mix(colour, vec3(1.), edge * .4);
  float a = clamp(1. - exp(-1.25 * sum) + edge * .5, 0., 1.) * bright;
  gl_FragColor = vec4(colour * a, a);
}`;

const NAMES = ['t', 'loud', 'open', 'listening', 'thinking', 'talking', 'bright', 'one', 'two', 'three'] as const;

function lamp(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('The glow couldn’t be drawn', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(NAMES.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<(typeof NAMES)[number], WebGLUniformLocation>;
  return { gl, at };
}

/** A theme's colour, as the three numbers the drawing wants. */
const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.trim().slice(i, i + 2), 16) / 255 || 0) as [number, number, number];

export function Glow({ phase, level }: { phase: Phase; level: { current: number } }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wanted = useRef(phase);
  const start = useRef(() => {});
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    const drawn = lamp(canvas.current!);
    if (!drawn) return setPlain(true);
    const { gl, at } = drawn;
    const now = { loud: 0, open: 0, listening: 0, thinking: 0, talking: 0, bright: 0 };
    let frame = 0;
    let before = 0;
    let clock = 0;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = (time: number) => {
      const passed = Math.min(0.05, (time - before) / 1000);
      before = time;
      if (!still) clock = (clock + passed) % 600;
      const p = wanted.current;
      const on = p !== 'idle';
      /** Moves part of the way there, the same distance in a second however often it draws. */
      const ease = (key: keyof typeof now, to: number, speed: number) => { now[key] += (to - now[key]) * (1 - Math.exp(-passed * speed)); };
      // Clawd's real voice when it can be measured, and otherwise something with the rhythm of speech.
      const talk = voiceLevel() ?? 0.35 + 0.3 * Math.sin(clock * 9) * Math.sin(clock * 3.7) + 0.2 * Math.sin(clock * 14.3);
      const loud = p === 'listening' ? level.current : p === 'speaking' ? talk : 0;
      // Quick to rise and slow to fall, like a flame.
      ease('loud', loud, loud > now.loud ? 18 : 5);
      ease('open', on ? 1.4 : 0.5, on ? 5 : 3);
      ease('bright', on ? 1 : 0, on ? 9 : 5);
      if (on) {
        ease('listening', p === 'listening' ? 1 : 0, 6);
        ease('thinking', p === 'thinking' ? 1 : 0, 6);
        ease('talking', p === 'speaking' ? 1 : 0, 6);
      }
      gl.uniform1f(at.t, clock);
      for (const [name, value] of Object.entries(now)) gl.uniform1f(at[name as keyof typeof now], value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!on && now.bright < 0.004) {
        gl.clear(gl.COLOR_BUFFER_BIT);
        Object.assign(now, { loud: 0, open: 0, listening: 0, thinking: 0, talking: 0, bright: 0 });
        frame = 0;
      } else frame = requestAnimationFrame(draw);
    };

    start.current = () => {
      const colours = getComputedStyle(canvas.current!);
      (['one', 'two', 'three'] as const).forEach((n, i) => gl.uniform3f(at[n], ...parts(colours.getPropertyValue(`--g${i + 1}`))));
      if (!frame && wanted.current !== 'idle') { before = performance.now(); frame = requestAnimationFrame(draw); }
    };
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(frame); start.current = () => {}; setPlain(true); };
    const c = canvas.current!;
    c.addEventListener('webglcontextlost', lost);
    return () => { cancelAnimationFrame(frame); c.removeEventListener('webglcontextlost', lost); start.current = () => {}; };
  }, [level]);

  useEffect(() => { wanted.current = phase; start.current(); }, [phase]);

  return <div className={`glow ${phase}${plain ? ' plain' : ''}`} aria-hidden="true"><canvas ref={canvas} width="256" height="72" /></div>;
}
