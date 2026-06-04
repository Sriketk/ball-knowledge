import { DurableObject } from "cloudflare:workers";
import { matchPlayer, headshotUrl } from "@ball-knowledge/players";

type Attach = { userId: string; seat: 0 | 1 };

type State = {
  turn: 0 | 1;
  used: Set<number>;
  scores: [number, number];
  started: boolean;
  turnDeadline: number;
};

const TURN_MS = 15_000;

export class Match extends DurableObject {
  state: State = {
    turn: 0,
    used: new Set(),
    scores: [0, 0],
    started: false,
    turnDeadline: 0,
  };

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade") !== "websocket") {
      return new Response("expected websocket", { status: 400 });
    }

    const url = new URL(req.url);
    const userId = url.searchParams.get("userId") ?? crypto.randomUUID();

    const sockets = this.ctx.getWebSockets();
    if (sockets.length >= 2) {
      return new Response("room full", { status: 409 });
    }

    const seat: 0 | 1 = sockets.length === 0 ? 0 : 1;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ userId, seat } satisfies Attach);

    server.send(JSON.stringify({ type: "seat", seat }));

    if (this.ctx.getWebSockets().length === 2 && !this.state.started) {
      this.state.started = true;
      this.state.turn = Math.random() < 0.5 ? 0 : 1;
      this.state.turnDeadline = Date.now() + TURN_MS;
      this.broadcast({
        type: "start",
        turn: this.state.turn,
        turnDeadline: this.state.turnDeadline,
      });
      await this.scheduleTimeout();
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

    const attach = ws.deserializeAttachment() as Attach;
    if (!this.state.started) return;
    if (attach.seat !== this.state.turn) {
      ws.send(JSON.stringify({ type: "error", reason: "not your turn" }));
      return;
    }

    const player = matchPlayer(parsed.name);
    if (!player) {
      this.endGame(1 - attach.seat as 0 | 1, "invalid");
      return;
    }
    if (this.state.used.has(player.id)) {
      this.endGame(1 - attach.seat as 0 | 1, "repeat");
      return;
    }

    this.state.used.add(player.id);
    this.state.scores[attach.seat]++;
    this.state.turn = (1 - attach.seat) as 0 | 1;
    this.state.turnDeadline = Date.now() + TURN_MS;

    this.broadcast({
      type: "accepted",
      by: attach.seat,
      player: { id: player.id, name: player.name, headshot: headshotUrl(player.id) },
      turn: this.state.turn,
      scores: this.state.scores,
      turnDeadline: this.state.turnDeadline,
    });
    await this.scheduleTimeout();
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    ws.close(code, reason);
    if (this.state.started) {
      const attach = ws.deserializeAttachment() as Attach | null;
      if (attach) this.endGame((1 - attach.seat) as 0 | 1, "disconnect");
    }
  }

  async alarm() {
    if (!this.state.started) return;
    if (Date.now() >= this.state.turnDeadline) {
      this.endGame((1 - this.state.turn) as 0 | 1, "timeout");
    }
  }

  private async scheduleTimeout() {
    await this.ctx.storage.setAlarm(this.state.turnDeadline + 100);
  }

  private endGame(winner: 0 | 1, reason: string) {
    this.broadcast({
      type: "end",
      winner,
      reason,
      scores: this.state.scores,
    });
    this.state.started = false;
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1000, "game over");
      } catch {}
    }
  }

  private broadcast(payload: unknown) {
    const s = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState === WebSocket.OPEN) ws.send(s);
    }
  }
}
