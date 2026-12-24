import React, { useState } from "react";
import { Check, Copy, Eye, Code2 } from "lucide-react";

interface CodeBlockProps {
  language?: string;
  code: string;
}

export function CodeBlock({ language = "", code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const normalizedLang = language.toLowerCase().trim();
  const isPreviewable =
    normalizedLang === "html" ||
    normalizedLang === "htm" ||
    normalizedLang === "svg" ||
    (normalizedLang === "" &&
      (code.includes("<html") || code.includes("<!DOCTYPE") || code.includes("<div")));

  const previewDoc =
    normalizedLang === "svg"
      ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff;">${code}</body></html>`
      : code;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900">
        <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400">
          {normalizedLang || "code"}
        </span>
        <div className="flex items-center gap-1.5">
          {isPreviewable && (
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {showPreview ? (
                <>
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Code</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {showPreview && isPreviewable ? (
        <div className="bg-white">
          <iframe
            title="Live code preview"
            srcDoc={previewDoc}
            sandbox="allow-scripts"
            className="w-full h-[360px] border-0 bg-white"
          />
        </div>
      ) : (
        <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono text-zinc-800 dark:text-zinc-200">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
