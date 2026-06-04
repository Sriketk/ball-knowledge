import { writeFileSync } from "node:fs";
import { join } from "node:path";

const URL =
  "https://stats.nba.com/stats/commonallplayers?LeagueID=00&Season=2024-25&IsOnlyCurrentSeason=0";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.nba.com/",
  Origin: "https://www.nba.com",
  "x-nba-stats-origin": "stats",
  "x-nba-stats-token": "true",
};

type Raw = {
  resultSets: Array<{
    name: string;
    headers: string[];
    rowSet: Array<Array<string | number | null>>;
  }>;
};

async function main() {
  console.log("Fetching all-time players from stats.nba.com...");
  const res = await fetch(URL, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as Raw;

  const set = data.resultSets[0];
  const idx = (h: string) => set.headers.indexOf(h);
  const PERSON_ID = idx("PERSON_ID");
  const DISPLAY = idx("DISPLAY_FIRST_LAST");
  const FROM = idx("FROM_YEAR");
  const TO = idx("TO_YEAR");
  const TEAM_ID = idx("TEAM_ID");
  const TEAM_ABBR = idx("TEAM_ABBREVIATION");

  const players = set.rowSet
    .map((row) => {
      const name = String(row[DISPLAY] ?? "").trim();
      const parts = name.split(" ");
      return {
        id: Number(row[PERSON_ID]),
        name,
        firstName: parts[0] ?? "",
        lastName: parts.slice(1).join(" "),
        teamId: row[TEAM_ID] ? Number(row[TEAM_ID]) : null,
        teamAbbr: row[TEAM_ABBR] ? String(row[TEAM_ABBR]) : null,
        fromYear: Number(row[FROM] ?? 0),
        toYear: Number(row[TO] ?? 0),
      };
    })
    .filter((p) => p.id && p.name);

  const out = join(process.cwd(), "packages/players/players.json");
  writeFileSync(out, JSON.stringify(players, null, 0));
  console.log(`Wrote ${players.length} players → ${out}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
