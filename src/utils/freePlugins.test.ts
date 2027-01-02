import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_PLUGIN_IDS, PLUGIN_OAUTH_PROVIDERS, buildDefaultPluginRecords, isPluginAvailableInStore } from "./plugins.ts";
import { fetchBooks, fetchCountryInfo, fetchCryptoPrice, fetchCurrencyRate, fetchDictionaryEntry, fetchHackerNews, gatherLivePluginData, parseCurrencyQuery } from "../../functions/api/_shared/livePluginData.ts";
const json=(body:unknown)=>new Response(JSON.stringify(body),{status:200,headers:{"content-type":"application/json"}});
const mockFetch=(async(url:string)=>{
 if(url.includes("frankfurter")) return json({date:"2026-12-30",base:"USD",quote:"PKR",rate:280});
 if(url.includes("wiktionary")) return json({en:[{partOfSpeech:"Adjective",definitions:[{definition:"Able to recover quickly."}]}]});
 if(url.includes("openlibrary")) return json({docs:[{title:"Dune",author_name:["Frank Herbert"],first_publish_year:1965,key:"/works/OL1"}]});
 if(url.includes("hn.algolia")) return json({hits:[{title:"Show HN: Omni",points:42,url:"https://example.org/story",objectID:"1"}]});
 if(url.includes("restcountries")) return json([{name:{common:"Pakistan"},capital:["Islamabad"],population:240000000,region:"Asia",currencies:{PKR:{name:"Pakistani rupee"}},languages:{urd:"Urdu",eng:"English"}}]);
 if(url.includes("coingecko")) return json({bitcoin:{usd:100000,pkr:28000000,usd_24h_change:2.5}});
 return new Response("no",{status:404});
}) as typeof fetch;
describe("free real plugins",()=>{
 it("registers nine free built-ins and hides coming-soon from store",()=>{
  for(const id of ["currency","dictionary","books","hacker-news","countries","crypto","tasveer-text","poster-text","roman-urdu"]) assert.ok(BUILTIN_PLUGIN_IDS.includes(id),id);
  const records=buildDefaultPluginRecords();
  assert.equal(isPluginAvailableInStore("currency",records),true); assert.equal(isPluginAvailableInStore("tasveer-text",records),true); assert.equal(isPluginAvailableInStore("poster-text",records),true); assert.equal(isPluginAvailableInStore("roman-urdu",records),true);
  assert.equal(isPluginAvailableInStore("gmail",records),false);
  assert.equal(isPluginAvailableInStore("github",{github:{id:"github",available:true,status:"disconnected"}}),true);
  assert.ok(!PLUGIN_OAUTH_PROVIDERS.github.scopes.includes("repo"));
 });
 it("parses currency queries",()=>{ assert.deepEqual(parseCurrencyQuery("convert 10 dollars to rupees"),{amount:10,from:"USD",to:"PKR"}); });
 it("fetches each free plugin with mocked live APIs",async()=>{
  const deps={fetchFn:mockFetch};
  assert.match((await fetchCurrencyRate("10 USD to PKR",deps)).directReply,/2800 PKR/);
  assert.match((await fetchDictionaryEntry("meaning of resilient",deps)).directReply,/recover quickly/);
  assert.match((await fetchBooks("books about Dune",deps)).directReply,/Frank Herbert/);
  assert.match((await fetchHackerNews("hacker news",deps)).directReply,/Show HN/);
  assert.match((await fetchCountryInfo("capital of Pakistan",deps)).directReply,/Islamabad/);     assert.match((await fetchCountryInfo("Roman Urdu mein sirf ek line mein batao: Pakistan ka darul hukumat kya hai?",deps)).directReply,/Islamabad/); const gb=await gatherLivePluginData("Roman Urdu mein batao: Pakistan ka darul hukumat kya hai?",["countries"],{fetchFn:mockFetch}); assert.match(gb.combinedContext,/Islamabad/);
  assert.match((await fetchCryptoPrice("bitcoin price",deps)).directReply,/100,000/);
 });
 it("gather triggers currency without wikipedia duplication",async()=>{
  const b=await gatherLivePluginData("convert 2 USD to PKR",["currency","wikipedia"],{fetchFn:mockFetch});
  assert.deepEqual(b.results.map(r=>r.pluginId),["currency"]);
 });
});
