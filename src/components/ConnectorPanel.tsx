import React, { useState } from "react";
import {
  disconnectGoogleConnector,
  isGoogleConnectorConnected,
  runBrowserFetch,
  runGoogleConnector,
  type ConnectorResult,
  type GoogleConnectorId,
} from "../utils/googleConnectors";

/** Real connect/use control for Settings connectors (issue #51). */
export function ConnectorPanel({ connectorId, name, userEmail, onOpenPlugins, onOpenAuth }: {
  connectorId: string;
  name: string;
  userEmail?: string;
  onOpenPlugins?: () => void;
  onOpenAuth?: () => void;
}) {
  const isGoogle = connectorId === "email" || connectorId === "calendar" || connectorId === "cloud_storage";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<ConnectorResult | null>(null);
  const connected = isGoogle && isGoogleConnectorConnected(connectorId as GoogleConnectorId);

  const run = async () => {
    setBusy(true); setOpen(true); setResult(null);
    const res = connectorId === "browser_automation"
      ? await runBrowserFetch(url.trim())
      : await runGoogleConnector(connectorId as GoogleConnectorId, userEmail);
    setResult(res); setBusy(false);
  };

  if (connectorId === "database") {
    return (
      <button type="button" onClick={() => onOpenPlugins?.()} className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">
        Connect in Plugins
      </button>
    );
  }
  if (isGoogle && !userEmail) {
    return (
      <button type="button" onClick={() => onOpenAuth?.()} className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">
        Sign in to connect
      </button>
    );
  }
  return (
    <>
      <button type="button" disabled={busy} onClick={() => connectorId === "browser_automation" ? setOpen(true) : void run()} className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer">
        {busy ? "Connecting..." : connected ? "Connected · View" : connectorId === "browser_automation" ? "Fetch URL" : "Connect"}
      </button>
      {open && (
        <div className="fixed inset-x-3 bottom-3 sm:inset-x-auto sm:right-6 sm:w-[480px] z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 shadow-2xl text-left" role="dialog" aria-label={name}>
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{name}</div>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-zinc-500 hover:underline cursor-pointer">Close</button>
          </div>
          {connectorId === "browser_automation" && (
            <div className="flex gap-2 mt-3">
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" className="flex-1 min-w-0 px-3 py-2 rounded-lg text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900" />
              <button type="button" disabled={busy || !url.trim()} onClick={() => void run()} className="px-3 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white disabled:opacity-60 cursor-pointer">{busy ? "Fetching..." : "Fetch"}</button>
            </div>
          )}
          {busy && <p className="text-xs text-zinc-500 mt-3">Working... Google consent popup may open.</p>}
          {result && !result.ok && <p className="text-xs text-red-600 dark:text-red-400 mt-3 break-words">{result.error}</p>}
          {result?.ok && (
            <div className="mt-3 space-y-2">
              {result.account && <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Connected: {result.account}</p>}
              {(result.items || []).length === 0 && <p className="text-xs text-zinc-500">No items found.</p>}
              {(result.items || []).map((item, i) => (
                <div key={i} className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 p-2.5">
                  <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 break-words">{item.title}</div>
                  {item.detail && <div className="text-[11px] text-zinc-500 dark:text-zinc-400 break-words mt-0.5">{item.detail}</div>}
                </div>
              ))}
            </div>
          )}
          {isGoogle && (
            <div className="flex gap-2 mt-3">
              <button type="button" disabled={busy} onClick={() => void run()} className="px-3 py-1.5 rounded-lg text-xs border border-zinc-200 dark:border-zinc-700 cursor-pointer">Refresh</button>
              <button type="button" onClick={() => { disconnectGoogleConnector(connectorId as GoogleConnectorId); setResult(null); setOpen(false); }} className="px-3 py-1.5 rounded-lg text-xs text-red-600 border border-zinc-200 dark:border-zinc-700 cursor-pointer">Disconnect</button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
