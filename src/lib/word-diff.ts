export interface Piece {
  text: string;
  changed: boolean;
}

const bare = (w: string) => w.toLowerCase().replace(/[^a-z0-9%$]/g, '');

/** Which words of two versions of a sentence stayed and which did not, each version in its own order. */
export function wordDiff(was: string, now: string): { was: Piece[]; now: Piece[] } {
  const a = was.split(/\s+/).filter(Boolean);
  const b = now.split(/\s+/).filter(Boolean);
  const length = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      length[i][j] = bare(a[i]) === bare(b[j]) ? length[i + 1][j + 1] + 1 : Math.max(length[i + 1][j], length[i][j + 1]);
    }
  }
  const keptA = new Set<number>();
  const keptB = new Set<number>();
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (bare(a[i]) === bare(b[j])) {
      keptA.add(i++);
      keptB.add(j++);
    } else if (length[i + 1][j] >= length[i][j + 1]) i += 1;
    else j += 1;
  }
  const pieces = (words: string[], kept: Set<number>) => {
    const out: Piece[] = [];
    words.forEach((w, i) => {
      // One small word that stayed between two changes would only make the marks flicker.
      const changed = !kept.has(i) || (w.length < 4 && i > 0 && i < words.length - 1 && !kept.has(i - 1) && !kept.has(i + 1));
      const last = out.at(-1);
      if (last && last.changed === changed) last.text += ` ${w}`;
      else out.push({ text: w, changed });
    });
    return out;
  };
  return { was: pieces(a, keptA), now: pieces(b, keptB) };
}
