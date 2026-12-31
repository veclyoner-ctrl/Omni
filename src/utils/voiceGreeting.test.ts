import assert from "node:assert/strict";
import test from "node:test";
import { instantVoiceGreetingReply } from "./voiceGreeting.ts";

test("hi/hello in a voice call gets an instant local reply", () => {
  assert.match(instantVoiceGreetingReply("Hi") ?? "", /^Hi!/);
  assert.match(instantVoiceGreetingReply("hello!") ?? "", /^Hi!/);
  assert.match(instantVoiceGreetingReply("Hello Omni") ?? "", /^Hi!/);
  assert.match(instantVoiceGreetingReply("how are you?") ?? "", /great/);
  assert.match(
    instantVoiceGreetingReply("Assalamu alaikum") ?? "",
    /^Wa alaikum assalam!/,
  );
  assert.match(instantVoiceGreetingReply("kya haal hai") ?? "", /theek/);
});

test("a greeting with a real question still goes to the model", () => {
  assert.equal(instantVoiceGreetingReply("hi, make a poster for my shop"), null);
  assert.equal(instantVoiceGreetingReply("hello what is the weather today"), null);
  assert.equal(instantVoiceGreetingReply(""), null);
});
