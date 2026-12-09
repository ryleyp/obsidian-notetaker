"use client";

import { alternateModel, formatCost, providerLabel } from "@/lib/models";
import { changedNoteSections } from "@/lib/noteSections";
import SourceEvidenceDrawer from "@/components/SourceEvidenceDrawer";

export default function NoteComparisonPanel({ current, alternative, loading, error, selectedModel, reviewModel, onRunAlternative, onApply, onUndo, canUndo, draftHistory, onRestore, sources }) {
  // reviewModel is the CSM's chosen reviewer (see RunModePicker); fall back
  // to the usual alternate provider only if this panel is used without one.
  const other = reviewModel || alternateModel(selectedModel);
  const changes = alternative ? changedNoteSections(current, alternative.content) : [];

  return (
    <section className="panel space-y-4 p-5" aria-label="AI review workspace">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-md">
          <h2 className="text-sm font-semibold text-gray-900">Check With Another Model</h2>
          <p className="mt-0.5 text-sm text-gray-500">Get a second draft or a review from the same sources. Nothing replaces your note until you accept it.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" disabled={loading} onClick={() => onRunAlternative("review", other)}>
            {loading ? "Reviewing…" : `Get ${providerLabel(other)} Second Opinion`}
          </button>
          <button type="button" className="btn-secondary" disabled={loading} onClick={() => onRunAlternative("independent", other)}>
            {loading ? "Drafting…" : `Run ${providerLabel(other)} Draft`}
          </button>
          <button type="button" className="btn-ghost" disabled={!canUndo} onClick={onUndo}>Undo Last Change</button>
        </div>
      </div>

      {alternative && (
        <div className="space-y-3 rounded-lg border border-hairline p-3">
          <div className="flex flex-wrap justify-between gap-2 text-xs">
            <strong>{providerLabel(alternative.model)} {alternative.kind === "independent" ? "independent draft" : "second opinion"}</strong>
            {alternative.cost && <span className="text-gray-500">{formatCost(alternative.cost)}</span>}
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <div><p className="mb-1 text-xs font-semibold">Current Note</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-paper-surface p-3 text-xs">{current}</pre></div>
            <div><p className="text-xs font-semibold mb-1">Alternative</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-obsidian-50 p-3 text-xs">{alternative.content}</pre></div>
          </div>
          {changes.length > 0 && (
            <details open>
              <summary className="cursor-pointer text-xs font-semibold">Accept Individual Sections ({changes.length})</summary>
              <div className="mt-2 space-y-2">
                {changes.map((section) => (
                  <div key={section.key} className="rounded border border-gray-200 p-2 text-xs">
                    <div className="flex items-center justify-between gap-2"><strong>{section.title}</strong><button type="button" className="btn-secondary text-xs" onClick={() => onApply(section.key)}>Use This Section</button></div>
                    <p className="mt-1 text-gray-600 whitespace-pre-wrap line-clamp-4">{section.content}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
          <button type="button" className="btn-primary" onClick={() => onApply(null)}>Use Complete Alternative</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <SourceEvidenceDrawer sources={sources || []} />

      {draftHistory?.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-gray-700">Draft History ({draftHistory.length})</summary>
          <div className="mt-2 space-y-1">
            {draftHistory.map((draft) => (
              <div key={draft.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline p-2 text-sm">
                <span><span className="font-medium text-gray-900">{draft.label}</span> · {draft.meetingTitle || "Untitled meeting"} · {providerLabel(draft.model)} · {draft.sourceCount} source{draft.sourceCount === 1 ? "" : "s"} · {new Date(draft.ts).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                <button type="button" className="link" onClick={() => onRestore(draft)}>Restore</button>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
