import { DurableObject } from "cloudflare:workers";
import { matchPlayer, headshotUrl, players, type Player } from "@ball-knowledge/players";

type Attach = { userId: string; seat: 0 | 1 };

type Round = {
  player: Player;
  startedAt: number;
  deadline: number;
};

type State = {
  started: boolean;
  scores: [number, number];
  used: Set<number>;
  lockoutUntil: [number, number];
  round: Round | null;
  roundNum: number;
};

const ROUND_MS = 20_000;
const WRONG_LOCKOUT_MS = 2_000;
const WIN_SCORE = 5;

export class Match extends DurableObject {
  state: State = {
    started: false,
    scores: [0, 0],
    used: new Set(),
    lockoutUntil: [0, 0],
    round: null,
    roundNum: 0,
  };

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade") !== "websocket") {
      return new Response("expected websocket", { status: 400 });
    }

    const url = new URL(req.url);
    const userId = url.searchParams.get("userId") ?? crypto.randomUUID();

    const sockets = this.ctx.getWebSockets();
    if (sockets.length >= 2) return new Response("room full", { status: 409 });

    const seat: 0 | 1 = sockets.length === 0 ? 0 : 1;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ userId, seat } satisfies Attach);
    server.send(JSON.stringify({ type: "seat", seat }));

    if (this.ctx.getWebSockets().length === 2 && !this.state.started) {
      this.state.started = true;
      this.nextRound();
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    if (typeof msg !== "string") return;
    let parsed: { type: string; name?: string };
    try {
      parsed = JSON.parse(msg);
    } catch {
      return;
    }
    if (parsed.type !== "guess" || !parsed.name) return;
    if (!this.state.started || !this.state.round) return;

    const attach = ws.deserializeAttachment() as Attach;
    const now = Date.now();

    if (now < this.state.lockoutUntil[attach.seat]) {
      ws.send(
        JSON.stringify({
          type: "locked",
          until: this.state.lockoutUntil[attach.seat],
        }),
      );
      return;
    }

    const guess = matchPlayer(parsed.name);
    const target = this.state.round.player;

    if (guess && guess.id === target.id) {
      this.state.scores[attach.seat]++;
      const winnerOfMatch = this.state.scores[attach.seat] >= WIN_SCORE;
      this.broadcast({
        type: "round_won",
        by: attach.seat,
        player: { id: target.id, name: target.name, headshot: headshotUrl(target.id, "large") },
        scores: this.state.scores,
      });

      if (winnerOfMatch) {
        this.broadcast({
          type: "end",
          winner: attach.seat,
          scores: this.state.scores,
        });
        this.state.started = false;
        this.state.round = null;
        for (const w of this.ctx.getWebSockets()) {
          try {
            w.close(1000, "game over");
          } catch {}
        }
        return;
      }

      setTimeout(() => this.nextRound(), 1500);
    } else {
      this.state.lockoutUntil[attach.seat] = now + WRONG_LOCKOUT_MS;
      ws.send(JSON.stringify({ type: "wrong", until: this.state.lockoutUntil[attach.seat] }));
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    ws.close(code, reason);
    if (this.state.started) {
      const attach = ws.deserializeAttachment() as Attach | null;
      if (attach) {
        const winner = (1 - attach.seat) as 0 | 1;
        this.broadcast({ type: "end", winner, reason: "disconnect", scores: this.state.scores });
        this.state.started = false;
      }
    }
  }

  async alarm() {
    if (!this.state.started || !this.state.round) return;
    if (Date.now() >= this.state.round.deadline) {
      this.broadcast({
        type: "round_timeout",
        player: {
          id: this.state.round.player.id,
          name: this.state.round.player.name,
          headshot: headshotUrl(this.state.round.player.id, "large"),
        },
        scores: this.state.scores,
      });
      setTimeout(() => this.nextRound(), 1500);
    }
  }

  private async nextRound() {
    if (!this.state.started) return;
    const pool = players.filter((p) => !this.state.used.has(p.id));
    if (pool.length === 0) {
      this.broadcast({ type: "end", winner: null, reason: "exhausted", scores: this.state.scores });
      this.state.started = false;
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.state.used.add(pick.id);
    this.state.roundNum++;
    const now = Date.now();
    this.state.round = {
      player: pick,
      startedAt: now,
      deadline: now + ROUND_MS,
    };
    this.state.lockoutUntil = [0, 0];

    this.broadcast({
      type: "round",
      roundNum: this.state.roundNum,
      headshot: headshotUrl(pick.id, "large"),
      deadline: this.state.round.deadline,
      scores: this.state.scores,
    });
    await this.ctx.storage.setAlarm(this.state.round.deadline + 100);
  }

  private broadcast(payload: unknown) {
    const s = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState === WebSocket.OPEN) ws.send(s);
    }
  }
}
