"use client";

import { providerLabel } from "@/lib/models";

export default function DraftRestoreList({ entries = [], onRestore, title = "Recent drafts" }) {
  if (!entries.length) return null;
  return (
    <details className="subpanel px-5 py-3">
      <summary className="cursor-pointer text-sm font-medium text-gray-800">{title} ({entries.length})</summary>
      <div className="mt-3 space-y-2">{entries.map((entry) => <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-white p-2 text-sm">
        <span><span className="font-medium text-gray-900">{entry.meetingTitle || entry.label}</span> · {entry.label} · {providerLabel(entry.model)} · {new Date(entry.ts).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
        <button type="button" className="btn-secondary" onClick={() => onRestore(entry)}>Restore</button>
      </div>)}</div>
    </details>
  );
}
