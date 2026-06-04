"use client";

import { useEffect, useRef, useState } from "react";

type Phase = "idle" | "waiting" | "playing" | "ended";

type Accepted = {
  type: "accepted";
  by: 0 | 1;
  player: { id: number; name: string; headshot: string };
  turn: 0 | 1;
  scores: [number, number];
  turnDeadline: number;
};

const REALTIME_URL =
  process.env.NEXT_PUBLIC_REALTIME_URL ?? "ws://localhost:8787";

export default function Play() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seat, setSeat] = useState<0 | 1 | null>(null);
  const [turn, setTurn] = useState<0 | 1>(0);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [history, setHistory] = useState<Accepted["player"][]>([]);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [result, setResult] = useState<{ winner: 0 | 1; reason: string } | null>(null);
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
    setHistory([]);
    setScores([0, 0]);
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
      if (m.type === "start") {
        setPhase("playing");
        setTurn(m.turn);
        setDeadline(m.turnDeadline);
      }
      if (m.type === "accepted") {
        const a = m as Accepted;
        setHistory((h) => [a.player, ...h]);
        setTurn(a.turn);
        setScores(a.scores);
        setDeadline(a.turnDeadline);
      }
      if (m.type === "end") {
        setResult({ winner: m.winner, reason: m.reason });
        setPhase("ended");
      }
    };
    ws.onclose = () => {
      if (phase === "playing") setPhase("ended");
    };
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!wsRef.current || phase !== "playing" || seat !== turn || !input.trim()) return;
    wsRef.current.send(JSON.stringify({ type: "guess", name: input.trim() }));
    setInput("");
  }

  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const myTurn = seat === turn;

  return (
    <main className="mx-auto max-w-2xl p-6">
      {phase === "idle" && (
        <button
          onClick={start}
          className="rounded-full bg-orange-500 px-8 py-3 font-bold text-black"
        >
          Find opponent
        </button>
      )}

      {phase === "waiting" && <p className="text-neutral-400">Waiting for opponent...</p>}

      {(phase === "playing" || phase === "ended") && (
        <>
          <div className="mb-4 flex items-center justify-between">
            <div className="text-sm">
              You: seat {seat} · Score {seat !== null ? scores[seat] : 0} —{" "}
              Opponent: {seat !== null ? scores[1 - seat] : 0}
            </div>
            {phase === "playing" && (
              <div className={`text-2xl font-mono ${remaining <= 5 ? "text-red-500" : ""}`}>
                {remaining}s
              </div>
            )}
          </div>

          {phase === "playing" && (
            <form onSubmit={submit} className="mb-6 flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={!myTurn}
                placeholder={myTurn ? "Name an NBA player..." : "Opponent's turn"}
                className="flex-1 rounded-md bg-neutral-900 px-4 py-2 outline-none ring-1 ring-neutral-800 focus:ring-orange-500 disabled:opacity-50"
                autoFocus
              />
              <button
                disabled={!myTurn}
                className="rounded-md bg-orange-500 px-6 font-bold text-black disabled:opacity-50"
              >
                Submit
              </button>
            </form>
          )}

          {phase === "ended" && result && (
            <div className="mb-6 rounded-md bg-neutral-900 p-4">
              <div className="text-2xl font-bold">
                {result.winner === seat ? "You won." : "You lost."}
              </div>
              <div className="text-sm text-neutral-400">Reason: {result.reason}</div>
              <button
                onClick={start}
                className="mt-4 rounded-full bg-orange-500 px-6 py-2 font-bold text-black"
              >
                Play again
              </button>
            </div>
          )}

          <div className="space-y-2">
            {history.map((p, i) => (
              <div
                key={`${p.id}-${i}`}
                className="flex items-center gap-3 rounded-md bg-neutral-900 p-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.headshot} alt={p.name} className="h-10 w-14 rounded object-cover" />
                <span>{p.name}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
