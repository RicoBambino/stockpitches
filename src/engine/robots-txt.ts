/** RFC 9309 asks readers to take in at least this much. */
const MOST_CHARS = 500_000;

/**
 * Whether a site's robots.txt lets an ordinary reader open this path. The longest rule that fits decides,
 * and a tie goes to "allow", as RFC 9309 says.
 */
export function mayOpen(robots: string, path: string, agent: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const raw of robots.slice(0, MOST_CHARS).split(/\r?\n/)) {
    const [, key, value] =
      raw
        .replace(/#.*/, '')
        .trim()
        .match(/^([a-z-]+)\s*:\s*(.*)$/i) ?? [];
    if (!key) continue;
    const name = key.toLowerCase();
    if (name === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      open = true;
      groups.at(-1)!.agents.push(value.toLowerCase());
    } else if (name === 'allow' || name === 'disallow') {
      open = false;
      if (value) groups.at(-1)?.rules.push({ allow: name === 'allow', path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  const [best] = rules
    .filter((r) => fits(r.path, path))
    .sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return best?.allow ?? true;
}

/** `*` stands for anything and a closing `$` for the end of the path. Piece by piece, so a rule full of stars costs nothing. */
function fits(rule: string, path: string): boolean {
  const whole = rule.endsWith('$');
  const [first, ...rest] = (whole ? rule.slice(0, -1) : rule).split(/\*+/);
  if (!path.startsWith(first)) return false;
  let at = first.length;
  for (const [i, piece] of rest.entries()) {
    if (whole && i === rest.length - 1) return path.length - piece.length >= at && path.endsWith(piece);
    const found = path.indexOf(piece, at);
    if (found < 0) return false;
    at = found + piece.length;
  }
  return !whole || at === path.length;
}
