export interface FreeProviderEnv { GROQ_API_KEY?: string; GROQ_API_KEY_2?: string; OPENROUTER_API_KEY?: string; OPENROUTER_API_KEY_2?: string; }
export async function freeProviderChat(env: FreeProviderEnv, system: string, user: string, fetchFn: typeof fetch = fetch): Promise<string> {
 const jobs: Array<{url:string;key:string;model:string}> = [];
 for (const key of [env.GROQ_API_KEY, env.GROQ_API_KEY_2]) if (key) for (const model of ["llama-3.3-70b-versatile","llama-3.1-8b-instant"]) jobs.push({url:"https://api.groq.com/openai/v1/chat/completions",key,model});
 for (const key of [env.OPENROUTER_API_KEY, env.OPENROUTER_API_KEY_2]) if (key) for (const model of ["meta-llama/llama-3.3-70b-instruct:free","google/gemini-2.0-flash-exp:free","deepseek/deepseek-chat-v3-0324:free"]) jobs.push({url:"https://openrouter.ai/api/v1/chat/completions",key,model});
 for (const job of jobs) { try { const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20000); const res = await fetchFn(job.url,{method:"POST",signal:ctrl.signal,headers:{"Content-Type":"application/json",Authorization:`Bearer ${job.key}`},body:JSON.stringify({model:job.model,messages:[{role:"system",content:system},{role:"user",content:user}],temperature:0.7})}); clearTimeout(timer); if (!res.ok) continue; const data:any = await res.json().catch(()=>null); const text = String(data?.choices?.[0]?.message?.content || "").trim(); if (text) return text; } catch {} }
 return "";
}
