import test from "node:test";
import assert from "node:assert/strict";
import { chooseRecordingMimeType, readTranscriptionText } from "./voiceInput.ts";

test("chooses the first supported recording MIME type without guessing when unsupported", () => {
  assert.equal(
    chooseRecordingMimeType((type) => type === "audio/mp4"),
    "audio/mp4"
  );
  assert.equal(chooseRecordingMimeType(() => false), undefined);
  assert.equal(chooseRecordingMimeType(), undefined);
});

test("surfaces transcription errors and rejects empty successful responses", () => {
  assert.equal(readTranscriptionText(true, { text: "  hello  " }), "hello");
  assert.throws(
    () => readTranscriptionText(false, { error: "Try a smaller recording." }),
    /smaller recording/
  );
  assert.throws(() => readTranscriptionText(true, {}), /No speech was detected/);
});
