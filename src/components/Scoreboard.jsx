"use client";
import useSWR, { preload } from "swr"; // preload = fetch a key early and stash it in SWR's cache
import Link from "next/link";
import Skeleton from "@/components/Skeleton";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { prefetchProps } from "@/lib/prefetch";
import TeamLogo from "@/components/TeamLogo";

const fetcher = (url) => fetch(url).then((res) => res.json());

// formats a date like Thu, Oct 8 with a superscript, and has local time
function formatGameDate(dateString) {
  const d = new Date(dateString);
  const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
  const month = d.toLocaleDateString("en-US", { month: "short" });
  const day = d.getDate();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  /* ordinal suffix: 1st, 2nd, 3rd, 4th.....
  const suffix = day > 3 && day < 21 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[day % 10] || "th";
  */

  return (
    <>
      {weekday}, {month} {day} {time}
    </>
  );
}

export default function Scoreboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // read week from the URL's ?week= param — null means current week
  const week = searchParams.get("week") ? Number(searchParams.get("week")) : null;

  const url = week ? `/api/scores?week=${week}` : "/api/scores";
  const { data, error, isLoading } = useSWR(url, fetcher, {
    // d = the latest data. 15s while any game is live, 60s while games are still upcoming
    // (to catch kickoffs), and no polling at all once every game is final
    refreshInterval: (d) => {
      const events = d?.events || [];

      // a game is live: check every 30 seconds
      if (events.some((g) => g.status.type.state === "in")) return 30000;

      // games that haven't started
      const upcoming = events.filter((g) => g.status.type.state === "pre");
      if (upcoming.length === 0) return 0; // all finished: stop checking

      // does one start within 10 minutes (or should have already)?
      const soon = upcoming.some((g) => new Date(g.date) - Date.now() < 600000);

      return soon ? 30000 : 600000; // 30 seconds if soon, otherwise 10 minutes
    },
    keepPreviousData: true, // keep showing the old week while the new one loads
  });

  // the week on screen (null until the first load finishes)
  const shownWeek = week ?? data?.week?.number ?? null;

  // once a week is showing, quietly load the weeks on either side so Prev/Next feel instant
  useEffect(() => {
    if (!shownWeek) return;
    if (shownWeek > 1) preload(`/api/scores?week=${shownWeek - 1}`, fetcher);
    if (shownWeek < 18) preload(`/api/scores?week=${shownWeek + 1}`, fetcher);
  }, [shownWeek]);

  // track previous scores to detect changes and trigger a flash animation
  const prevScores = useRef({});
  const [flashIds, setFlashIds] = useState({});

  useEffect(() => {
    if (!data) return;
    const newFlashIds = {};
    data.events.forEach((game) => {
      const competitors = game.competitions[0].competitors;
      competitors.forEach((c) => {
        const key = `${game.id}-${c.team.id}`;
        if (prevScores.current[key] !== undefined && prevScores.current[key] !== c.score) {
          newFlashIds[key] = true;
        }
        prevScores.current[key] = c.score;
      });
    });
    if (Object.keys(newFlashIds).length > 0) {
      setFlashIds(newFlashIds);
      setTimeout(() => setFlashIds({}), 1000); // clear flash after 1s
    }
  }, [data]);

  if (error) return <p>Failed to load scores.</p>;
  // only show the spinner on the very first load; after that the old data stays visible.
  // (with keepPreviousData, isLoading stays true during a week switch, so we check data instead)
  if (!data) return <Skeleton variant="scores" />;

  // ESPN's response includes the current week number so we can initialize navigation from it
  const currentWeek = week ?? data?.week?.number ?? 1;

  return (
    <div>
      {/* week navigation */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => router.push(`/?week=${Math.max(1, currentWeek - 1)}`)}
          className="text-sm text-gray-300 rounded-full border border-white/15 px-4 py-1.5 cursor-pointer transition hover:border-crimson hover:text-white hover:shadow-[0_0_14px_rgba(139,0,0,0.5)]">
          ← Prev
        </button>
        <span className="text-gray-200 font-semibold">Week {currentWeek}</span>
        <button
          onClick={() => router.push(`/?week=${Math.min(18, currentWeek + 1)}`)}
          className="text-sm text-gray-300 rounded-full border border-white/15 px-4 py-1.5 cursor-pointer transition hover:border-crimson hover:text-white hover:shadow-[0_0_14px_rgba(139,0,0,0.5)]">
          Next →
        </button>
      </div>

      {/* dims slightly while the next week loads, so you can tell something is happening */}
      <div className={`grid gap-3 transition-opacity ${isLoading ? "opacity-60" : ""}`}>
        {data.events.map((game) => {
          // ESPN lists competitors as [home, away] or [away, home] depending on game — sort by homeAway field
          const competitors = game.competitions[0].competitors;
          const home = competitors.find((c) => c.homeAway === "home");
          const away = competitors.find((c) => c.homeAway === "away");
          const odds = game.competitions[0].odds?.[0]; // betting line from ESPN
          const situation = game.status.type.state === "in" ? game.competitions[0].situation : null; // live-only: down, distance, ball spot, possession

          return (
            <Link key={game.id} href={`/games/${game.id}`} className="card card-hover group block p-3" {...prefetchProps(`/api/games/${game.id}`)}>
              {/* game status at top, small and subtle */}
              <p className="flex items-center gap-2 text-xs text-gray-400 mb-2 group-hover:text-gray-100">
                {/* pulsing red dot for live games */}
                {game.status.type.state === "in" && <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />}
                {game.status.type.state === "pre" ? formatGameDate(game.date) : game.status.type.detail}
              </p>
              {situation?.downDistanceText && (
                <p
                  className={`mb-2 inline-block rounded-full border px-2 py-0.5 text-[11px] tabular-nums ${situation.isRedZone ? "border-red-500/50 bg-red-900/40 text-red-300" : "border-gold/30 bg-gold/10 text-gold"}`}>
                  {situation.downDistanceText}
                  {situation.isRedZone ? " · RED ZONE" : ""}
                </p>
              )}

              {game.status.type.state === "pre" && odds?.details && (
                <p className="inline-block rounded-full border border-white/10 bg-white/5 px-2 py-0.5 mb-2 text-[11px] tabular-nums text-gray-300">{odds.details}</p>
              )}

              {/* away team row */}
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <TeamLogo src={away.team.logo} alt={away.team.displayName} size={24} className="w-6 h-6" />
                  <span className="text-gray-300 text-sm group-hover:text-white">{away.team.shortDisplayName}</span>
                  {situation?.possession === away.team.id && <span className="text-gold text-xs">●</span>}
                </div>
                {game.status.type.state !== "pre" && (
                  <span
                    className={`font-bold text-lg tabular-nums text-gray-300 group-hover:text-white transition-colors ${flashIds[`${game.id}-${away.team.id}`] ? "text-gold scale-125" : ""} inline-block`}>
                    {away.score}
                  </span>
                )}
              </div>

              {/* home team row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TeamLogo src={home.team.logo} alt={home.team.displayName} size={24} className="w-6 h-6" />
                  <span className="text-gray-300 text-sm group-hover:text-white">{home.team.shortDisplayName}</span>
                  {situation?.possession === home.team.id && <span className="text-gold text-xs">●</span>}
                </div>
                {game.status.type.state !== "pre" && (
                  <span
                    className={`font-bold text-lg tabular-nums text-gray-300 group-hover:text-white transition-colors ${flashIds[`${game.id}-${home.team.id}`] ? "text-gold scale-125" : ""} inline-block`}>
                    {home.score}
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
