"use client";

import { Children, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { formatCost } from "@/lib/models";
import { extractReferencedSourceIds, sourceExcerpt, stripCitationMarkers } from "@/lib/sourceBundle";
import { fixNoteEntry, lintNoteEntry } from "@/lib/sfdcHarvest";
import { detectHealthSession, lintHealthNote } from "@/lib/healthSession";
import { CheckCircleIcon, CheckIcon, CopyIcon, PathCrumbs, SaveIcon, Spinner } from "@/components/icons";

// One-click revision instructions for the regenerate panel. Each fills the
// instruction box so the CSM can tweak before submitting.
const REGENERATE_PRESETS = [
  {
    label: "Tighten and Consolidate",
    instruction:
      "Tighten the whole note: keep every fact, name, number, and date, but merge overlapping bullets, state each point exactly once, and cut filler wording.",
  },
  {
    label: "Remove Sentiment",
    instruction:
      "Remove all sentiment, mood, and vibe commentary. Keep stated positions as plain facts (who said what), with no emotional interpretation.",
  },
  {
    label: "Sharpen Action Items",
    instruction:
      "Make every action item a concrete, verifiable task with a specific owner, and remove duplicates between Action Items and Next Steps.",
  },
];

function textFromChildren(children) {
  return Children.toArray(children)
    .map((child) => (typeof child === "string" ? child : ""))
    .join("");
}

function Paragraph({ children }) {
  const text = textFromChildren(children).trim();
  if (/^(#[a-z][a-z0-9-]*\s*)+$/i.test(text)) {
    return (
      <div className="mb-2 flex flex-wrap gap-1">
        {/* A note can repeat a tag; show it once rather than rendering two
            children under the same key. */}
        {[...new Set(text.split(/\s+/).filter(Boolean))].map((tag) => (
          <span key={tag} className="tag-chip">
            {tag}
          </span>
        ))}
      </div>
    );
  }

  return <p>{children}</p>;
}

export default function NotesPreview({
  notes,
  onNotesChange,
  onSave,
  saving,
  saved,
  savedPath,
  streaming,
  onCancel,
  onRetry,
  canRetry,
  todosSaved,
  todoistSaved,
  sfdcReportSaved,
  customerFactsSaved,
  updatedExisting,
  backupPath,
  updatingExisting,
  cost,
  sourceBundle,
  onRegenerate,
  regenerating,
  regenerateError,
  onGenerateFollowUp,
  followUpDraft,
  followUpLoading,
  followUpError,
  followUpCost,
  onSaveFollowUp,
  followUpSaving,
  followUpSavedPath,
  followUpSaveError,
  ownerNames = [],
  ownerPronouns = "",
  otherAccounts = [],
  todoistCompletions,
  onCloseTodoistTasks,
  closingTodoist,
  modelLabel = "",
}) {
  const [viewMode, setViewMode] = useState("preview");
  const [regenerationInstruction, setRegenerationInstruction] = useState("");
  const [followUpAudience, setFollowUpAudience] = useState("customer");
  const [followUpTone, setFollowUpTone] = useState("warm-professional");
  const [followUpInstructions, setFollowUpInstructions] = useState("");
  const editable = typeof onNotesChange === "function";
  const sources = useMemo(() => sourceBundle?.allSources || [], [sourceBundle]);
  const referencedIds = useMemo(() => extractReferencedSourceIds(notes), [notes]);
  const referencedSources = useMemo(() => {
    const byId = new Map(sources.map((source) => [source.id, source]));
    return referencedIds.map((id) => byId.get(id)).filter(Boolean);
  }, [referencedIds, sources]);

  // The SFDC entry is the part of this note that gets pasted somewhere
  // else verbatim, so it is checked here, before the note is saved.
  const entryCheck = useMemo(() => (streaming ? null : lintNoteEntry(notes, { ownerNames })), [notes, streaming, ownerNames]);

  // A scorecard session's note is read again months later, by the scorecard
  // build rather than by a person, so the things that make it unusable then
  // (a missing pillar, a merged speaker, an unsourced usage figure) are
  // checked here while the transcript is still open.
  const healthCheck = useMemo(() => {
    if (streaming || !notes) return null;
    const heading = notes.match(/^#\s+(.+)$/m)?.[1] || "";
    const session = detectHealthSession({ title: heading, transcript: notes });
    if (!session.isHealthSession) return null;
    return { session, issues: lintHealthNote(notes, { type: session.type, ownerNames, ownerPronouns, otherAccounts }) };
  }, [notes, streaming, ownerNames, ownerPronouns, otherAccounts]);

  function fixEntry() {
    if (!editable) return;
    const { content, applied } = fixNoteEntry(notes, { ownerNames });
    if (applied.length) onNotesChange(content);
  }

  const copyToClipboard = () => {
    navigator.clipboard.writeText(stripCitationMarkers(notes)).catch(() => {});
  };

  const copyFollowUp = () => {
    navigator.clipboard.writeText(followUpDraft || "").catch(() => {});
  };

  function submitRegeneration() {
    const instruction = regenerationInstruction.trim();
    if (!instruction || !onRegenerate) return;
    onRegenerate(instruction);
  }

  function submitFollowUp() {
    if (!onGenerateFollowUp) return;
    onGenerateFollowUp({
      audience: followUpAudience,
      tone: followUpTone,
      instructions: followUpInstructions,
    });
  }

  const wordCount = notes.trim() ? notes.trim().split(/\s+/).length : 0;
  const savedFile = savedPath ? savedPath.split(/[\\/]/).pop() : "";
  const savedFolder = savedPath && savedPath.includes("/") ? savedPath.slice(0, savedPath.lastIndexOf("/")) : "";

  // Everything else the save touched, listed quietly under the main result.
  const extras = [];
  if (backupPath) extras.push({ key: "backup", text: <>Original backed up to <Path value={backupPath} /></> });
  if (customerFactsSaved) extras.push({ key: "facts", text: <>Customer callouts rebuilt in <Path value={customerFactsSaved.path} /></> });
  if (todosSaved) extras.push({ key: "todos", text: <>{todosSaved.count} action item{todosSaved.count !== 1 ? "s" : ""} added to <Path value={todosSaved.path} /></> });
  if (todoistSaved) extras.push({
    key: "todoist",
    warn: Boolean(todoistSaved.error || todoistSaved.failed),
    text: todoistSaved.error
      ? <>Todoist tasks were not added: {todoistSaved.error}. Check the Todoist token in Settings.</>
      : <>{todoistSaved.count} task{todoistSaved.count !== 1 ? "s" : ""} added to Todoist{todoistSaved.skipped ? `, ${todoistSaved.skipped} already there` : ""}{todoistSaved.failed ? `, ${todoistSaved.failed} failed` : ""}</>,
  });
  if (todoistCompletions?.closed > 0 && !todoistCompletions.proposals?.length) extras.push({ key: "closed", text: <>{todoistCompletions.closed} Todoist task{todoistCompletions.closed !== 1 ? "s" : ""} closed</> });
  if (sfdcReportSaved) extras.push({ key: "sfdc", text: <>SFDC activity added to <Path value={sfdcReportSaved.path} /></> });

  const tabs = [
    { id: "preview", label: "Preview" },
    { id: "raw", label: "Markdown" },
    ...(sources.length > 0 ? [{ id: "sources", label: "Sources" }] : []),
  ];

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-6 py-3">
        <div className="segmented" role="tablist" aria-label="Note view">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={viewMode === tab.id}
              onClick={() => setViewMode(tab.id)}
              className="segmented-item"
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={copyToClipboard} className="btn-ghost">
            <CopyIcon />
            Copy
          </button>
          {streaming && onCancel && (
            <button type="button" onClick={onCancel} className="btn-secondary">
              Cancel
            </button>
          )}
          {!streaming && canRetry && onRetry && (
            <button type="button" onClick={onRetry} className="btn-ghost">
              Generate Again
            </button>
          )}
        </div>
      </div>

      {streaming && (
        <div className="border-b border-hairline px-6 py-3" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2 font-medium text-gray-900">
              <Spinner className="h-4 w-4 text-obsidian-600" />
              Writing Notes{modelLabel ? ` With ${modelLabel}` : ""}…
            </span>
            <span className="text-gray-500 tabular-nums">{wordCount.toLocaleString()} words so far</span>
          </div>
          <div className="relative mt-3 h-1 overflow-hidden rounded-full bg-paper-surface" role="progressbar" aria-label="Writing progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={75}>
            <div className="absolute inset-y-0 left-0 w-3/4 rounded-full bg-obsidian-400" />
            <div className="progress-indeterminate absolute inset-y-0 left-0 w-1/3 rounded-full bg-white/50" />
          </div>
        </div>
      )}

      <div className="px-6 py-8 sm:px-10">
        {viewMode === "preview" ? (
          <div className="markdown-preview max-h-[640px] overflow-y-auto break-words">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                p: Paragraph,
                a: ({ children, ...props }) => (
                  <a {...props} target="_blank" rel="noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {notes}
            </ReactMarkdown>
          </div>
        ) : viewMode === "sources" ? (
          <SourcePanel sources={sources} referencedSources={referencedSources} referencedIds={referencedIds} />
        ) : editable ? (
          <textarea
            aria-label="Note Markdown"
            className="input min-h-[600px] resize-y font-mono text-xs leading-relaxed"
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            spellCheck={false}
          />
        ) : (
          <pre className="max-h-[600px] overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-gray-700">
            {notes}
          </pre>
        )}
      </div>

      {healthCheck && (
        <CheckBanner
          ok={healthCheck.issues.length === 0}
          hard={healthCheck.issues.some((i) => i.severity === "hard")}
          okText={<><span className="font-medium text-gray-900">Scorecard session note is complete.</span> Ratings, ownership and follow-ups are all captured for the next scorecard build.</>}
          summary={<><span className="font-medium text-gray-900">Scorecard Session Check:</span> {healthCheck.issues.length} thing{healthCheck.issues.length !== 1 ? "s" : ""} the quarterly scorecard needs that this note does not have yet.</>}
          issues={healthCheck.issues}
        />
      )}

      {entryCheck && (
        <CheckBanner
          ok={entryCheck.issues.length === 0}
          hard={entryCheck.issues.some((i) => i.severity === "hard")}
          okText={<><span className="font-medium text-gray-900">SFDC entry is ready to post.</span> {entryCheck.row?.comments.length} characters, within Salesforce limits, no first person and no markers.</>}
          summary={<><span className="font-medium text-gray-900">SFDC Entry Check:</span> {entryCheck.issues.length} issue{entryCheck.issues.length !== 1 ? "s" : ""} to fix before posting this as written.</>}
          issues={entryCheck.issues}
          action={editable && entryCheck.fixable > 0 && (
            <button type="button" onClick={fixEntry} className="btn-secondary" title="Applies only fixes that cannot change meaning">
              Fix {entryCheck.fixable} Safe Issue{entryCheck.fixable !== 1 ? "s" : ""}
            </button>
          )}
        />
      )}

      {!streaming && (onRegenerate || onGenerateFollowUp) && (
        <div className="grid gap-4 border-t border-hairline px-6 py-6">
          {onRegenerate && (
            <div className="rounded-lg border border-hairline p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-gray-900">Ask for Changes</h3>
                {regenerating && (
                  <span className="flex items-center gap-1.5 text-sm text-gray-500" role="status"><Spinner className="h-3.5 w-3.5" /> Rewriting…</span>
                )}
              </div>
              <div className="mb-2 flex flex-wrap gap-1">
                {REGENERATE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setRegenerationInstruction(preset.instruction)}
                    disabled={regenerating}
                    className="btn-ghost border border-hairline text-xs"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <textarea
                aria-label="Describe the changes you want"
                className="input resize-y text-sm leading-relaxed"
                rows={3}
                placeholder="e.g. Make the action items more concrete and tighten the SFDC summary…"
                value={regenerationInstruction}
                onChange={(event) => setRegenerationInstruction(event.target.value)}
              />
              {regenerateError && <p role="alert" className="mt-2 text-sm text-red-700">{regenerateError} Your current note is unchanged. Try again.</p>}
              <button
                type="button"
                onClick={submitRegeneration}
                disabled={regenerating || !regenerationInstruction.trim()}
                className="btn-secondary mt-3"
              >
                {regenerating ? "Rewriting…" : "Regenerate Notes"}
              </button>
            </div>
          )}

          {onGenerateFollowUp && (
            <div className="rounded-lg border border-hairline p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-gray-900">Follow-Up Draft</h3>
                {followUpCost && <span className="font-mono text-xs text-gray-500">{formatCost(followUpCost)}</span>}
              </div>
              <div className="mb-2 grid grid-cols-2 gap-2">
                <select aria-label="Follow-up draft audience" className="input" value={followUpAudience} onChange={(event) => setFollowUpAudience(event.target.value)}>
                  <option value="customer">Customer</option>
                  <option value="internal">Internal Team</option>
                  <option value="mixed">Customer Plus NI Owners</option>
                </select>
                <select aria-label="Follow-up draft tone" className="input" value={followUpTone} onChange={(event) => setFollowUpTone(event.target.value)}>
                  <option value="warm-professional">Warm and Professional</option>
                  <option value="concise-direct">Concise and Direct</option>
                  <option value="technical">Technical</option>
                  <option value="executive">Executive</option>
                </select>
              </div>
              <textarea
                aria-label="Follow-up instructions"
                className="input resize-y text-sm leading-relaxed"
                rows={2}
                placeholder="Optional, e.g. include only CSM-owned next steps…"
                value={followUpInstructions}
                onChange={(event) => setFollowUpInstructions(event.target.value)}
              />
              {followUpError && <p role="alert" className="mt-2 text-sm text-red-700">{followUpError} Try drafting it again.</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={submitFollowUp}
                  disabled={followUpLoading}
                  className="btn-secondary"
                >
                  {followUpLoading ? "Drafting…" : followUpDraft ? "Draft Again" : "Draft Follow-Up"}
                </button>
                {followUpDraft && (
                  <>
                    <button type="button" onClick={copyFollowUp} className="btn-ghost">Copy Draft</button>
                    <button
                      type="button"
                      onClick={onSaveFollowUp}
                      disabled={followUpSaving || Boolean(followUpSavedPath)}
                      className="btn-ghost"
                    >
                      {followUpSaving
                        ? "Saving…"
                        : followUpSavedPath
                          ? "Saved to Obsidian"
                          : "Save to Follow Up Emails"}
                    </button>
                  </>
                )}
              </div>
              {followUpSaveError && <p role="alert" className="mt-2 text-sm text-red-700">{followUpSaveError}</p>}
              {followUpSavedPath && (
                <p className="mt-2 flex min-w-0 items-center gap-1.5 text-sm text-gray-600">
                  <CheckIcon className="h-4 w-4 text-obsidian-600" /> Saved to <Path value={followUpSavedPath} />
                </p>
              )}
              {followUpDraft && (
                <pre className="mt-3 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border border-hairline bg-paper-warm p-3 text-sm leading-relaxed text-gray-800">
                  {followUpDraft}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      <div className="border-t border-hairline bg-paper-warm px-6 py-5" aria-live="polite">
        {saved ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <CheckCircleIcon className="mt-0.5 h-5 w-5 text-obsidian-600" />
                <div className="min-w-0">
                  <p className="text-base font-semibold text-gray-900">{updatedExisting ? "Note Updated in Obsidian" : "Note Saved to Obsidian"}</p>
                  <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr]">
                    <dt className="text-gray-600">Note</dt>
                    <dd className="min-w-0 break-words font-medium text-gray-900">{savedFile}</dd>
                    <dt className="text-gray-600">Folder</dt>
                    <dd className="min-w-0"><PathCrumbs path={savedFolder} className="bg-white" /></dd>
                  </dl>
                </div>
              </div>
              <button type="button" disabled className="btn-secondary whitespace-nowrap">
                <CheckIcon className="h-4 w-4 text-obsidian-600" />
                Saved
              </button>
            </div>

            {extras.length > 0 && (
              <ul className="space-y-1.5 border-t border-hairline pt-4 text-sm text-gray-600">
                {extras.map((item) => (
                  <li key={item.key} className="flex min-w-0 items-start gap-2.5">
                    <span className={`mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full ${item.warn ? "bg-amber-500" : "bg-obsidian-400"}`} aria-hidden="true" />
                    <span className="min-w-0 break-words">{item.text}</span>
                  </li>
                ))}
              </ul>
            )}

            {todoistCompletions?.proposals?.length > 0 && (
              <div className="space-y-2 rounded-lg border border-hairline bg-white p-4 text-sm">
                <p className="text-gray-800">
                  <span className="font-medium text-gray-900">{todoistCompletions.proposals.length} open Todoist task{todoistCompletions.proposals.length !== 1 ? "s" : ""}</span>{" "}
                  look{todoistCompletions.proposals.length === 1 ? "s" : ""} finished by this note.
                </p>
                <ul className="divide-y divide-hairline">
                  {todoistCompletions.proposals.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block font-medium text-gray-900">{item.content}</span>
                        <span className="block text-gray-500">
                          {item.certain ? "Ticked off in this note" : item.reason}
                          {item.evidence ? `: “${item.evidence}”` : ""}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onCloseTodoistTasks?.([item.id])}
                        disabled={closingTodoist}
                        className="btn-secondary whitespace-nowrap"
                      >
                        Close Task
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => onCloseTodoistTasks?.(todoistCompletions.proposals.map((item) => item.id))}
                  disabled={closingTodoist}
                  className="btn-primary"
                >
                  {closingTodoist ? "Closing…" : `Close All ${todoistCompletions.proposals.length}`}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm">
              <p className="text-gray-700">{streaming ? "You can save once the note is finished." : "Review the note, then save it to your vault."}</p>
              {cost && !streaming && <p className="mt-0.5 font-mono text-xs text-gray-500">{formatCost(cost)}</p>}
            </div>
            <button
              type="button"
              onClick={onSave}
              disabled={saving || saved || streaming}
              className="btn-primary whitespace-nowrap"
            >
              {saving ? (
                <>
                  <Spinner className="h-4 w-4" />
                  Saving…
                </>
              ) : (
                <>
                  <SaveIcon className="h-4 w-4" />
                  {updatingExisting ? "Update in Obsidian" : "Save to Obsidian"}
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Path({ value }) {
  return <span className="break-all font-mono text-xs text-gray-800">{value}</span>;
}

function CheckBanner({ ok, hard, okText, summary, issues, action }) {
  const tone = ok ? "bg-obsidian-400" : hard ? "bg-red-500" : "bg-amber-500";
  return (
    <div className="border-t border-hairline px-6 py-4 text-sm text-gray-700">
      <div className="flex items-start gap-2.5">
        <span className={`mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full ${tone}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{ok ? okText : summary}</p>
            {action}
          </div>
          {!ok && (
            <ul className="space-y-1">
              {issues.map((issue) => (
                <li key={issue.code} className="text-gray-700">
                  <span className={`font-medium ${issue.severity === "hard" ? "text-red-700" : "text-amber-800"}`}>{issue.severity === "hard" ? "Must Fix" : "Should Fix"}:</span> {issue.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function SourcePanel({ sources, referencedSources, referencedIds }) {
  const displayed = referencedSources.length ? referencedSources : sources;

  return (
    <div className="max-h-[600px] overflow-y-auto space-y-3">
      <div className="subpanel p-3">
        <p className="text-sm font-medium text-gray-800">
          {referencedSources.length
            ? `${referencedSources.length} cited source${referencedSources.length !== 1 ? "s" : ""}`
            : "No source citations found in this note yet"}
        </p>
        {referencedIds.length > 0 && (
          <p className="mt-1 text-xs text-gray-500">Referenced IDs: {referencedIds.join(", ")}</p>
        )}
      </div>

      {displayed.map((source) => (
        <div key={source.id} className="rounded-lg border border-hairline bg-white p-4">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2">
              <span className="rounded bg-paper-surface px-2 py-1 font-mono text-xs text-gray-700">{source.id}</span>
              <span className="text-xs font-medium text-gray-500">{source.label}</span>
            </div>
            {referencedIds.includes(source.id) && (
              <span className="text-xs font-medium text-obsidian-700">Cited</span>
            )}
          </div>
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-gray-700">{sourceExcerpt(source)}</p>
        </div>
      ))}
    </div>
  );
}
