/**
 * Format timestamp into clean, local 12-hour time (e.g. "7:38 PM").
 * Gracefully handles missing/invalid timestamps by returning empty string (never "Invalid Date").
 */
export function formatReplyTime(timestamp?: number | string | Date | null): string {
  if (timestamp === undefined || timestamp === null) return "";
  let date: Date;
  if (timestamp instanceof Date) {
    date = timestamp;
  } else if (typeof timestamp === "number") {
    if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
    date = new Date(timestamp);
  } else if (typeof timestamp === "string") {
    const trimmed = timestamp.trim();
    if (!trimmed) return "";
    const parsed = Date.parse(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) return "";
    date = new Date(parsed);
  } else {
    return "";
  }

  if (Number.isNaN(date.getTime())) return "";

  let hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  hours = hours ? hours : 12; // 0 becomes 12
  const minutesStr = minutes < 10 ? `0${minutes}` : `${minutes}`;
  return `${hours}:${minutesStr} ${ampm}`;
}

export function formatLocalDateTime(timestamp?: number | string | Date | null): string {
  if (timestamp === undefined || timestamp === null) return "";
  const date =
    timestamp instanceof Date
      ? timestamp
      : typeof timestamp === "number"
      ? new Date(timestamp)
      : typeof timestamp === "string" && timestamp.trim()
      ? new Date(timestamp)
      : null;
  if (!date || !Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
