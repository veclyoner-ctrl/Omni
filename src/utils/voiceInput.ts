export interface TranscriptionResponse {
  text?: unknown;
  error?: unknown;
}

export function chooseRecordingMimeType(
  isTypeSupported?: (mimeType: string) => boolean
): string | undefined {
  if (!isTypeSupported) return undefined;
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((mimeType) =>
    isTypeSupported(mimeType)
  );
}

export function readTranscriptionText(
  responseOk: boolean,
  payload: TranscriptionResponse
): string {
  const text = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!responseOk) {
    throw new Error(
      typeof payload.error === "string" && payload.error.trim()
        ? payload.error
        : "Transcription failed. Please retry."
    );
  }
  if (!text) {
    throw new Error("No speech was detected. Try again in a quiet place.");
  }
  return text;
}
