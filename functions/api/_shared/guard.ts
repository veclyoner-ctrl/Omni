export interface ApiGuardInput { path: string; method: string; origin: string | null; contentLength: number | null; userId: string | null; ip: string; now?: number; }
export interface ApiGuardRejection { status: number; error: string; }
const HOUR = 60*60*1000;
const RULES: Record<string,{guest:number;user:number;maxBytes:number;auth?:boolean}> = {
 "/api/chat":{guest:30,user:300,maxBytes:25*1024*1024},
 "/api/image":{guest:10,user:60,maxBytes:25*1024*1024},
 "/api/tts":{guest:30,user:120,maxBytes:64*1024},
 "/api/transcribe":{guest:10,user:60,maxBytes:12*1024*1024},
 "/api/plugins/browser":{guest:0,user:60,maxBytes:64*1024,auth:true},
 "/api/websites/generate":{guest:0,user:30,maxBytes:256*1024,auth:true},"/api/share":{guest:0,user:60,maxBytes:256*1024,auth:true},
};
const buckets = new Map<string,{count:number;resetAt:number}>();
export function resetApiGuardForTests(): void { buckets.clear(); }
export function isGuardedApiPath(path: string): boolean { return path in RULES; }
export function clientIpFromHeaders(headers: { get(name:string): string | null }): string { return headers.get("cf-connecting-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown"; }
export function guardApiRequest(input: ApiGuardInput): ApiGuardRejection | null {
 const rule = RULES[input.path]; if (!rule || input.method.toUpperCase() !== "POST") return null;
 if (!input.origin) return { status: 403, error: "Origin required" };
 if (rule.auth && !input.userId) return { status: 401, error: "Sign in required" };
 if (input.contentLength !== null && input.contentLength > rule.maxBytes) return { status: 413, error: "Request too large" };
 const now = input.now ?? Date.now(); const limit = input.userId ? rule.user : rule.guest; const key = `${input.path}:${input.userId ? `u:${input.userId}` : `ip:${input.ip}`}`;
 const bucket = buckets.get(key);
 if (!bucket || bucket.resetAt <= now) { buckets.set(key,{count:1,resetAt:now+HOUR}); return null; }
 if (bucket.count >= limit) return { status: 429, error: "Rate limit exceeded" };
 bucket.count += 1; return null;
}
