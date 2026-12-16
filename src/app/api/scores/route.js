//gets scores every 15 seconds
import { HEADERS, cachedJson } from "@/lib/espn";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const week = searchParams.get("week");

  try {
    const url = week ? `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=${week}&seasontype=2` : "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

    // no-store: never reuse an old ESPN copy, so the first visitor after a quiet period still gets fresh scores
    const res = await fetch(url, { headers: HEADERS, cache: "no-store" });

    if (!res.ok) {
      // your old code used `data` here before it existed, which crashes
      return Response.json({ error: `ESPN returned ${res.status}` }, { status: 502 });
    }

    const data = await res.json();

    // is any game being played right now?
    const live = data.events?.some((e) => e.status.type.state === "in");

    // visitors share one saved copy: 15s if live, 60s if not (0 = never serve an expired copy)
    return cachedJson(data, live ? 15 : 60, 0);
  } catch (err) {
    // catch network/parse errors
    return Response.json({ error: err.message }, { status: 500 });
  }
}
