export { Lobby } from "./lobby";
export { Match } from "./match";

export interface Env {
  LOBBY: DurableObjectNamespace;
  MATCH: DurableObjectNamespace;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Upgrade",
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

    if (url.pathname === "/lobby") {
      const id = env.LOBBY.idFromName("global");
      return env.LOBBY.get(id).fetch(req);
    }

    if (url.pathname.startsWith("/match/")) {
      const roomId = url.pathname.split("/")[2];
      if (!roomId) return new Response("missing room", { status: 400 });
      const id = env.MATCH.idFromName(roomId);
      return env.MATCH.get(id).fetch(req);
    }

    return new Response("ball-knowledge realtime", { headers: CORS });
  },
};
