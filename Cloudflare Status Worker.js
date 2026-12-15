/**
 * Space Cat SMP — 100% Real-Time Server Status Webhook Worker (Cloudflare Workers Free Tier)
 *
 * How it works:
 * 1. Create a free Cloudflare Worker at https://dash.cloudflare.com -> Workers & Pages -> Create Worker
 * 2. Paste this code and deploy.
 * 3. (Optional) Bind a KV namespace named `STATUS_KV` in Worker Settings -> Variables -> KV Namespace Bindings
 *    so status persists across worker restarts (otherwise in-memory cache still works while warm).
 * 4. Add Environment Variable `WEBHOOK_SECRET` in Worker Settings (e.g., "spacecat263") so only your server can update status.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Webhook-Secret',
  'Cache-Control': 'no-store, no-cache, must-revalidate'
};

let memoryState = {
  online: false,
  playersOnline: 0,
  playersMax: 20,
  playerList: [],
  version: 'Java 26.3',
  motd: 'Space Cat SMP 26.3',
  event: 'init',
  updatedAt: new Date().toISOString()
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // GET: Your GitHub Pages website fetches live status from here
    if (request.method === 'GET') {
      let current = memoryState;
      if (env && env.STATUS_KV) {
        const stored = await env.STATUS_KV.get('latest_status', { type: 'json' });
        if (stored) current = stored;
      }

      // Auto-mark offline if server hasn't sent a heartbeat in > 3 minutes (e.g. crash/force stop)
      const ageMs = Date.now() - new Date(current.updatedAt || 0).getTime();
      const stale = current.online && ageMs > 3 * 60 * 1000;

      return new Response(
        JSON.stringify({
          ...current,
          online: stale ? false : Boolean(current.online),
          stale
        }),
        {
          status: 200,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' }
        }
      );
    }

    // POST: Your Minecraft server plugin (or DiscordSRV / Webhook) pushes status updates here
    if (request.method === 'POST') {
      const expectedSecret = env && env.WEBHOOK_SECRET;
      const providedSecret =
        url.searchParams.get('secret') ||
        request.headers.get('X-Webhook-Secret') ||
        (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');

      if (expectedSecret && providedSecret !== expectedSecret) {
        return new Response(JSON.stringify({ error: 'Unauthorized webhook secret' }), {
          status: 401,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' }
        });
      }

      let body = {};
      try {
        body = await request.json();
      } catch (_) {
        body = {};
      }

      // Support both direct JSON payloads AND Discord-formatted webhook payloads!
      const contentText = (
        body.content ||
        (Array.isArray(body.embeds) && body.embeds[0] && (body.embeds[0].title || body.embeds[0].description)) ||
        ''
      ).toLowerCase();

      let online = typeof body.online === 'boolean' ? body.online : memoryState.online;
      if (contentText.includes('server has started') || contentText.includes('server started') || contentText.includes('online')) {
        online = true;
      } else if (contentText.includes('server has stopped') || contentText.includes('server stopped') || contentText.includes('offline')) {
        online = false;
      }

      const nextState = {
        online,
        playersOnline: online ? Number(body.playersOnline ?? body.players?.online ?? memoryState.playersOnline ?? 0) : 0,
        playersMax: Number(body.playersMax ?? body.players?.max ?? 20),
        playerList: online && Array.isArray(body.playerList) ? body.playerList : [],
        version: body.version || 'Java 26.3',
        motd: body.motd || 'Space Cat SMP 26.3',
        event: body.event || (online ? 'heartbeat_or_start' : 'stop'),
        updatedAt: new Date().toISOString()
      };

      memoryState = nextState;
      if (env && env.STATUS_KV) {
        await env.STATUS_KV.put('latest_status', JSON.stringify(nextState));
      }

      return new Response(JSON.stringify({ ok: true, status: nextState }), {
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' }
      });
    }

    return new Response('Method Not Allowed', { status: 405, headers: CORS_HEADERS });
  }
};