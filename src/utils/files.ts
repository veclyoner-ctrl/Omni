import type { Attachment, DataChartSpec } from "../types";
import { analyzeTable, parseCsvText, toCsvString } from "./dataAnalysis";
import {
  isRasterImageFile,
  MAX_RAW_PHOTO_READ_BYTES,
  normalizeImageFile,
} from "./imageUpload";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB honest client parsing cap
const MAX_EXTRACTED_CHARS = 12000;

export interface ParsedFileResult {
  attachment: Attachment;
  chart?: DataChartSpec | null;
  error?: string;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("Could not read text file."));
    reader.readAsText(file);
  });
}

function readAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error || new Error("Could not read binary file."));
    reader.readAsArrayBuffer(file);
  });
}

async function extractVideoMetadata(file: File): Promise<{ note: string; frameDataUrl?: string }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve({
        note: `Video file "${file.name}" (${(file.size / 1024 / 1024).toFixed(2)} MB). Browser metadata preview timed out; full audio/video stream parsing is not enabled on this endpoint.`,
      });
    }, 3500);

    video.onloadeddata = () => {
      try {
        const dur = Number.isFinite(video.duration) ? `${video.duration.toFixed(1)}s` : "unknown";
        const dims = `${video.videoWidth}x${video.videoHeight}`;
        const canvas = document.createElement("canvas");
        const maxW = 640;
        const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const ctx = canvas.getContext("2d");
        let frameDataUrl: string | undefined;
        if (ctx && video.videoWidth > 0 && video.videoHeight > 0) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          frameDataUrl = canvas.toDataURL("image/jpeg", 0.75);
        }
        clearTimeout(timer);
        cleanup();
        resolve({
          note: `Video metadata — File: ${file.name}, Size: ${(file.size / 1024 / 1024).toFixed(2)} MB, Duration: ${dur}, Resolution: ${dims}. (Limit: a single preview frame is analyzed visually; full audio track transcription is not run automatically.)`,
          frameDataUrl,
        });
      } catch {
        clearTimeout(timer);
        cleanup();
        resolve({
          note: `Video file "${file.name}" attached (${(file.size / 1024 / 1024).toFixed(2)} MB). Could not capture preview frame in browser.`,
        });
      }
    };

    video.onerror = () => {
      clearTimeout(timer);
      cleanup();
      resolve({
        note: `Video file "${file.name}" could not be decoded in this browser. Try MP4/WebM or upload a screenshot frame.`,
      });
    };

    video.src = url;
  });
}

export async function parseUploadedFile(file: File): Promise<ParsedFileResult> {
  const nameLower = file.name.toLowerCase();
  const ext = nameLower.includes(".") ? nameLower.split(".").pop() || "" : "";
  const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `att_${Date.now()}`;

  const isRasterImg = isRasterImageFile(file.name, file.type);
  const effectiveMaxBytes = isRasterImg ? MAX_RAW_PHOTO_READ_BYTES : MAX_UPLOAD_BYTES;

  if (file.size > effectiveMaxBytes) {
    return {
      attachment: {
        id,
        type: "file",
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        dataUrl: "",
        size: file.size,
        parseNote: `File is ${(file.size / 1024 / 1024).toFixed(1)} MB, which exceeds the ${isRasterImg ? 25 : 10} MB browser limit. Please choose a smaller file.`,
      },
      error: `${file.name} is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max size is ${isRasterImg ? 25 : 10} MB.`,
    };
  }

  // 1. Images (auto-downscale large photos & convert unsupported raster formats cleanly)
  if (isRasterImg) {
    try {
      const normalized = await normalizeImageFile(file);
      return {
        attachment: {
          id,
          type: "image",
          name: file.name,
          mimeType: normalized.mimeType,
          dataUrl: normalized.dataUrl,
          size: normalized.byteLength,
        },
      };
    } catch {
      if (file.size <= MAX_UPLOAD_BYTES && file.type.startsWith("image/")) {
        const dataUrl = await readAsDataUrl(file);
        return {
          attachment: {
            id,
            type: "image",
            name: file.name,
            mimeType: file.type || "image/jpeg",
            dataUrl,
            size: file.size,
          },
        };
      }
      return {
        attachment: {
          id,
          type: "file",
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          dataUrl: "",
          size: file.size,
          parseNote: `Could not decode image "${file.name}". Please try a JPEG, PNG, or WebP photo.`,
        },
        error: `Could not prepare ${file.name}. Please try a JPEG, PNG, or WebP photo.`,
      };
    }
  }

  // 2. Videos (metadata + preview frame)
  if (file.type.startsWith("video/") || ["mp4", "webm", "mov", "mkv"].includes(ext)) {
    const meta = await extractVideoMetadata(file);
    return {
      attachment: {
        id,
        type: meta.frameDataUrl ? "image" : "file",
        name: file.name,
        mimeType: meta.frameDataUrl ? "image/jpeg" : file.type || "video/mp4",
        dataUrl: meta.frameDataUrl || "",
        size: file.size,
        extractedText: meta.note,
        parseNote: meta.note,
      },
    };
  }

  // 3. CSV spreadsheets
  if (ext === "csv" || file.type === "text/csv") {
    const text = await readAsText(file);
    const table = parseCsvText(text);
    const analysis = analyzeTable(table);
    const extracted = `${analysis.summaryMarkdown}\n\nSample CSV rows:\n${text.slice(0, 6000)}`.slice(
      0,
      MAX_EXTRACTED_CHARS
    );
    const dataUrl = await readAsDataUrl(file);
    return {
      attachment: {
        id,
        type: "file",
        name: file.name,
        mimeType: "text/csv",
        dataUrl,
        size: file.size,
        extractedText: extracted,
        parseNote: `Parsed CSV: ${analysis.rowCount} rows × ${table.headers.length} columns`,
      },
      chart: analysis.chart ? { ...analysis.chart, fileName: file.name.replace(/\.[^.]+$/, "") + "-report.csv" } : null,
    };
  }

  // 4. Excel (.xlsx) via read-excel-file (honest conversion note for legacy .xls)
  if (ext === "xls") {
    return {
      attachment: {
        id,
        type: "file",
        name: file.name,
        mimeType: file.type || "application/vnd.ms-excel",
        dataUrl: "",
        size: file.size,
        parseNote: `Legacy .xls file "${file.name}" is not supported directly in the browser. Please re-save it as .xlsx or .csv and upload again.`,
      },
      error: `Legacy .xls isn't supported directly — please save ${file.name} as .xlsx or .csv.`,
    };
  }

  if (ext === "xlsx") {
    try {
      const readXlsxFile = (await import("read-excel-file/browser")).default;
      const sheets = await readXlsxFile(file);
      if (!sheets.length) {
        throw new Error("Workbook contains no sheets.");
      }
      const sheetNames = sheets.map((s) => s.sheet);
      const firstSheet = sheets[0];
      const normalizedRows: string[][] = firstSheet.data
        .map((row) =>
          row.map((cell) => {
            if (cell === null || cell === undefined) return "";
            if (cell instanceof Date) return cell.toISOString().slice(0, 10);
            return String(cell).trim();
          })
        )
        .filter((row) => row.some((c) => c !== ""));

      const table =
        normalizedRows.length > 0
          ? { headers: normalizedRows[0], rows: normalizedRows.slice(1) }
          : { headers: [], rows: [] };
      const csv = table.headers.length > 0 ? toCsvString(table) : "";
      const analysis = analyzeTable(table);
      const extracted = [
        `Workbook "${file.name}" — Sheets: ${sheetNames.join(", ")} (showing "${firstSheet.sheet}")`,
        analysis.summaryMarkdown,
        "",
        "Preview CSV data:",
        csv.slice(0, 6000),
      ]
        .join("\n")
        .slice(0, MAX_EXTRACTED_CHARS);
      return {
        attachment: {
          id,
          type: "file",
          name: file.name,
          mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          dataUrl: "",
          size: file.size,
          extractedText: extracted,
          parseNote: `Parsed Excel: ${sheetNames.length} sheet(s), ${analysis.rowCount} rows in "${firstSheet.sheet}"`,
        },
        chart: analysis.chart
          ? { ...analysis.chart, fileName: file.name.replace(/\.[^.]+$/, "") + "-report.csv" }
          : null,
      };
    } catch (err) {
      return {
        attachment: {
          id,
          type: "file",
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          dataUrl: "",
          size: file.size,
          parseNote: `Could not parse Excel file "${file.name}": ${err instanceof Error ? err.message : "unknown error"}.`,
        },
        error: `Could not parse ${file.name}. Ensure it is a valid .xlsx file.`,
      };
    }
  }

  // 5. Word (.docx) via mammoth
  if (ext === "docx") {
    try {
      const mammoth = await import("mammoth");
      const buf = await readAsArrayBuffer(file);
      const result = await mammoth.extractRawText({ arrayBuffer: buf });
      const text = (result.value || "").trim().slice(0, MAX_EXTRACTED_CHARS);
      if (!text) {
        return {
          attachment: {
            id,
            type: "file",
            name: file.name,
            mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            dataUrl: "",
            size: file.size,
            parseNote: `DOCX "${file.name}" contained no extractable text (it may only contain scanned images).`,
          },
        };
      }
      return {
        attachment: {
          id,
          type: "file",
          name: file.name,
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          dataUrl: "",
          size: file.size,
          extractedText: text,
          parseNote: `Parsed DOCX: ${text.length.toLocaleString()} characters extracted`,
        },
      };
    } catch (err) {
      return {
        attachment: {
          id,
          type: "file",
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          dataUrl: "",
          size: file.size,
          parseNote: `Could not parse DOCX "${file.name}": ${err instanceof Error ? err.message : "unknown error"}.`,
        },
        error: `Could not parse ${file.name}. Legacy .doc files aren't supported — please convert to .docx or .pdf.`,
      };
    }
  }

  // 6. PDF (passed natively via base64 inlineData to Gemini; max 4MB inline safety check)
  if (ext === "pdf" || file.type === "application/pdf") {
    if (file.size > 4 * 1024 * 1024) {
      return {
        attachment: {
          id,
          type: "file",
          name: file.name,
          mimeType: "application/pdf",
          dataUrl: "",
          size: file.size,
          parseNote: `PDF "${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB. Inline PDF analysis works best under 4 MB; please split or compress it.`,
        },
        error: `${file.name} exceeds 4 MB inline PDF limit.`,
      };
    }
    const dataUrl = await readAsDataUrl(file);
    return {
      attachment: {
        id,
        type: "file",
        name: file.name,
        mimeType: "application/pdf",
        dataUrl,
        size: file.size,
        parseNote: "PDF ready for analysis",
      },
    };
  }

  // 7. Plain text / code / markdown / JSON
  const textExts = new Set([
    "txt", "md", "json", "js", "ts", "tsx", "jsx", "py", "html", "css", "sql", "xml", "yaml", "yml", "log",
  ]);
  if (file.type.startsWith("text/") || file.type === "application/json" || textExts.has(ext)) {
    const text = (await readAsText(file)).slice(0, MAX_EXTRACTED_CHARS);
    const dataUrl = await readAsDataUrl(file);
    return {
      attachment: {
        id,
        type: "file",
        name: file.name,
        mimeType: file.type || "text/plain",
        dataUrl,
        size: file.size,
        extractedText: text,
        parseNote: `Loaded text (${text.length.toLocaleString()} chars)`,
      },
    };
  }

  // 8. Honest fallback for unsupported binary file types
  return {
    attachment: {
      id,
      type: "file",
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      dataUrl: "",
      size: file.size,
      parseNote: `File type ".${ext || "unknown"}" is not supported for automatic parsing. Supported: PDF, DOCX, XLSX, CSV, TXT, MD, JSON, code files, images, and short videos.`,
    },
    error: `Unsupported file type: .${ext || "unknown"}`,
  };
}
