import { DurableObject } from "cloudflare:workers";

type Attach = { userId: string };

export class Lobby extends DurableObject {
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade") !== "websocket") {
      return new Response("expected websocket", { status: 400 });
    }

    const url = new URL(req.url);
    const userId = url.searchParams.get("userId") ?? crypto.randomUUID();

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ userId } satisfies Attach);

    // try pair with first waiting socket
    const waiting = this.ctx.getWebSockets().filter((w) => w !== server && w.readyState === WebSocket.OPEN);
    if (waiting.length > 0) {
      const other = waiting[0];
      const roomId = crypto.randomUUID();
      const otherAttach = other.deserializeAttachment() as Attach | null;
      const payload = JSON.stringify({ type: "matched", roomId });
      other.send(payload);
      server.send(payload);
      // close lobby connections — clients reconnect to /match/:roomId
      other.close(1000, "matched");
      server.close(1000, "matched");
      console.log(`paired ${otherAttach?.userId} + ${userId} → room ${roomId}`);
    } else {
      server.send(JSON.stringify({ type: "waiting" }));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(_ws: WebSocket, _msg: string | ArrayBuffer) {
    // lobby ignores messages — pairing happens on connect
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    ws.close(code, reason);
  }
}
