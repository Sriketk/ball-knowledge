import playersJson from "./players.json";

export type Player = {
  id: number;
  name: string;
  firstName: string;
  lastName: string;
  teamId: number | null;
  teamAbbr: string | null;
  fromYear: number;
  toYear: number;
};

export const players: Player[] = playersJson as Player[];

export function headshotUrl(id: number, size: "small" | "large" = "small"): string {
  const dims = size === "small" ? "260x190" : "1040x760";
  return `https://cdn.nba.com/headshots/nba/latest/${dims}/${id}.png`;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array(b.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr.push(Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost));
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

const index: Map<string, Player> = new Map();
for (const p of players) index.set(normalize(p.name), p);

export function matchPlayer(input: string, maxDistance = 2): Player | null {
  const n = normalize(input);
  if (!n) return null;
  const exact = index.get(n);
  if (exact) return exact;
  let best: { p: Player; d: number } | null = null;
  for (const [key, p] of index) {
    const d = levenshtein(n, key);
    if (d <= maxDistance && (!best || d < best.d)) best = { p, d };
  }
  return best ? best.p : null;
}
