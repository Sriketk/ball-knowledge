"use client";

import { useEffect, useRef, useState } from "react";

type Phase = "idle" | "waiting" | "playing" | "reveal" | "ended";

const REALTIME_URL = process.env.NEXT_PUBLIC_REALTIME_URL ?? "ws://localhost:8787";
const WIN_SCORE = 5;

export default function Play() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seat, setSeat] = useState<0 | 1 | null>(null);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [headshot, setHeadshot] = useState<string | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [reveal, setReveal] = useState<{ name: string; headshot: string; by: 0 | 1 | null } | null>(null);
  const [result, setResult] = useState<{ winner: 0 | 1 | null; reason?: string } | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [input, setInput] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const userIdRef = useRef<string>("");

  useEffect(() => {
    userIdRef.current = crypto.randomUUID();
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  function start() {
    setPhase("waiting");
    setResult(null);
    setReveal(null);
    setScores([0, 0]);
    setHeadshot(null);
    const lobby = new WebSocket(`${REALTIME_URL}/lobby?userId=${userIdRef.current}`);
    lobby.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "matched") {
        lobby.close();
        connectMatch(m.roomId);
      }
    };
    lobby.onerror = () => setPhase("idle");
  }

  function connectMatch(roomId: string) {
    const ws = new WebSocket(`${REALTIME_URL}/match/${roomId}?userId=${userIdRef.current}`);
    wsRef.current = ws;
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "seat") setSeat(m.seat);
      if (m.type === "round") {
        setPhase("playing");
        setHeadshot(m.headshot);
        setDeadline(m.deadline);
        setScores(m.scores);
        setReveal(null);
        setLockedUntil(0);
        setInput("");
      }
      if (m.type === "round_won") {
        setReveal({ name: m.player.name, headshot: m.player.headshot, by: m.by });
        setScores(m.scores);
        setPhase("reveal");
      }
      if (m.type === "round_timeout") {
        setReveal({ name: m.player.name, headshot: m.player.headshot, by: null });
        setScores(m.scores);
        setPhase("reveal");
      }
      if (m.type === "wrong" || m.type === "locked") {
        setLockedUntil(m.until);
      }
      if (m.type === "end") {
        setResult({ winner: m.winner, reason: m.reason });
        setPhase("ended");
      }
    };
    ws.onclose = () => {
      if (phase === "playing" || phase === "reveal") setPhase((p) => (p === "ended" ? p : "ended"));
    };
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!wsRef.current || phase !== "playing" || !input.trim()) return;
    if (Date.now() < lockedUntil) return;
    wsRef.current.send(JSON.stringify({ type: "guess", name: input.trim() }));
    setInput("");
  }

  const roundRemaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const locked = now < lockedUntil;
  const lockRemaining = Math.max(0, ((lockedUntil - now) / 1000).toFixed(1));

  return (
    <main className="mx-auto max-w-2xl p-6">
      {phase === "idle" && (
        <button onClick={start} className="rounded-full bg-orange-500 px-8 py-3 font-bold text-black">
          Find opponent
        </button>
      )}

      {phase === "waiting" && <p className="text-neutral-400">Waiting for opponent...</p>}

      {(phase === "playing" || phase === "reveal" || phase === "ended") && (
        <>
          <div className="mb-4 flex items-center justify-between">
            <div className="text-sm">
              You: <span className="font-bold">{seat !== null ? scores[seat] : 0}</span> — Opp:{" "}
              <span className="font-bold">{seat !== null ? scores[1 - seat] : 0}</span> · first to {WIN_SCORE}
            </div>
            {phase === "playing" && (
              <div className={`text-2xl font-mono ${roundRemaining <= 5 ? "text-red-500" : ""}`}>
                {roundRemaining}s
              </div>
            )}
          </div>

          {(phase === "playing" || phase === "reveal") && (
            <div className="mb-4 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={phase === "reveal" && reveal ? reveal.headshot : headshot ?? ""}
                alt="player"
                className="h-72 w-auto rounded-lg bg-neutral-900 object-cover"
              />
            </div>
          )}

          {phase === "reveal" && reveal && (
            <div className="mb-4 text-center">
              <div className="text-2xl font-bold">{reveal.name}</div>
              <div className="text-sm text-neutral-400">
                {reveal.by === null
                  ? "Timed out."
                  : reveal.by === seat
                    ? "You got it."
                    : "Opponent got it."}
              </div>
            </div>
          )}

          {phase === "playing" && (
            <form onSubmit={submit} className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={locked}
                placeholder={locked ? `Locked ${lockRemaining}s` : "Type player name..."}
                className="flex-1 rounded-md bg-neutral-900 px-4 py-2 outline-none ring-1 ring-neutral-800 focus:ring-orange-500 disabled:opacity-50"
                autoFocus
              />
              <button
                disabled={locked}
                className="rounded-md bg-orange-500 px-6 font-bold text-black disabled:opacity-50"
              >
                Enter
              </button>
            </form>
          )}

          {phase === "ended" && result && (
            <div className="mt-4 rounded-md bg-neutral-900 p-4 text-center">
              <div className="text-2xl font-bold">
                {result.winner === null
                  ? "Draw."
                  : result.winner === seat
                    ? "You won."
                    : "You lost."}
              </div>
              {result.reason && <div className="text-sm text-neutral-400">{result.reason}</div>}
              <button
                onClick={start}
                className="mt-4 rounded-full bg-orange-500 px-6 py-2 font-bold text-black"
              >
                Play again
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
