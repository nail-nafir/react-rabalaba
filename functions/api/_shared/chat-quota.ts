import type { ChatContext } from "./chat-research";

const dayMs = 86_400_000;
let resumeAt = 0;

// A 4006 is account-wide. Cache only the reset time, never a user or request.
async function quotaCache(context: ChatContext, until?: number) {
  if (typeof caches === "undefined" || !caches.open) return;
  try {
    const cache = await caches.open("sensei-quota");
    const key = new Request(new URL("/workers-ai/reset", context.request.url));
    if (until) {
      const ttl = Math.ceil((until - Date.now()) / 1000);
      if (ttl > 0) await cache.put(key, new Response(String(until), { headers: { "Cache-Control": "max-age=" + ttl } }));
    } else {
      const cached = await cache.match(key);
      if (cached) resumeAt = Math.max(resumeAt, Number(await cached.text()) || 0);
    }
  } catch {
    // Cache API is best effort per data center. The isolate still remembers a hard stop.
  }
}

export async function pauseInference(context: ChatContext, started: number) {
  resumeAt = (Math.floor(started / dayMs) + 1) * dayMs;
  await quotaCache(context, resumeAt);
}

export async function claimInference(context: ChatContext, signal: AbortSignal) {
  if (resumeAt <= Date.now()) await quotaCache(context);
  if (resumeAt > Date.now()) return "exhausted";
  const response = await fetch(new URL("/rest/v1/rpc/claim_sensei_call", context.env.VITE_SUPABASE_URL), {
    method: "POST",
    headers: {
      apikey: context.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: context.request.headers.get("Authorization")!,
      "Content-Type": "application/json",
    },
    body: "{}",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    redirect: "manual",
  });
  if (!response.ok) throw new Error("Sensei quota unavailable");
  const granted: unknown = await response.json();
  if (typeof granted !== "boolean") throw new Error("Invalid quota response");
  return granted ? "allowed" : "limited";
}
