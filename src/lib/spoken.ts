/** Writes text the way it should be said: "14:30" becomes "2:30 pm", and marks that can't be spoken go. */
export function forSpeaking(text: string): string {
  return text
    .replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*[ap]\.?m)/gi, (_, h: string, m: string) => {
      const hour = Number(h);
      if (m === '00' && hour === 0) return 'midnight';
      if (m === '00' && hour === 12) return 'midday';
      return `${hour % 12 || 12}${m === '00' ? '' : `:${m}`} ${hour < 12 ? 'am' : 'pm'}`;
    })
    .replace(/[*_#`~]|\p{Extended_Pictographic}|\uFE0F/gu, '')
    .replace(/\s+/g, ' ').trim();
}

/** Deepgram takes up to 2,000 characters. Shorter pieces start sooner, and most replies are a single one. */
const LONGEST = 500;

/** Splits text at the ends of sentences into pieces that are spoken one after the other. */
export function piecesOf(text: string): string[] {
  const pieces: string[] = [];
  for (let sentence of forSpeaking(text).split(/(?<=[.!?…]["”’)]?)\s+(?=\S)/).filter(Boolean)) {
    if (pieces.length && pieces.at(-1)!.length + sentence.length < LONGEST) {
      pieces[pieces.length - 1] += ` ${sentence}`;
      continue;
    }
    while (sentence.length > LONGEST) {
      const space = sentence.lastIndexOf(' ', LONGEST);
      pieces.push(sentence.slice(0, space > 0 ? space : LONGEST).trim());
      sentence = sentence.slice(space > 0 ? space : LONGEST).trim();
    }
    pieces.push(sentence);
  }
  return pieces;
}
