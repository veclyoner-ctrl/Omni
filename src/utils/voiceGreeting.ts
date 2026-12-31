// Instant local replies for pure greetings in a voice call.
// A bare "hi" / "hello" must be answered foran (right away): no /api/chat
// round-trip and no waiting for the model to stream a first sentence.
// Anything with a real question in it returns null and goes to the model.
export function instantVoiceGreetingReply(text: string): string | null {
  const n = text
    .toLowerCase()
    .replace(/[.!?،۔؟]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!n) return null;
  if (
    /^(assalamu alaikum|assalamualaikum|asalam alaikum|salam|salaam|السلام علیکم)( omni)?$/.test(n)
  ) {
    return "Wa alaikum assalam! Ji, main hazir hoon. Bataiye, kya madad karoon?";
  }
  if (/^(hi|hello|hey|hii+|helo)( there| omni)?$/.test(n)) {
    return "Hi! I'm listening. How can I help you?";
  }
  if (/^(good morning|good afternoon|good evening)( omni)?$/.test(n)) {
    return "Hello! I'm listening. How can I help you?";
  }
  if (/^((hi|hello|hey) )?how are you( doing)?$/.test(n)) {
    return "I'm doing great, thanks! How are you?";
  }
  if (
    /^(kya haal hai|kya hal hai|kaise ho|kaisay ho|kaise hain|kaisay hain|آپ کیسے ہیں|کیا حال ہے)$/.test(n)
  ) {
    return "Main bilkul theek hoon, shukriya! Aap sunaiye, kya madad karoon?";
  }
  return null;
}
