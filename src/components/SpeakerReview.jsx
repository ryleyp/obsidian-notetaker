"use client";

import { useState } from "react";
import { parseSpeakerTurns, buildLabeledTranscript, mergeUp } from "@/lib/speakers";

// Speakers are told apart by a small colored dot, not by colored pills.
const PALETTE = [
  "bg-obsidian-400",
  "bg-amber-400",
  "bg-sky-400",
  "bg-rose-400",
  "bg-violet-400",
  "bg-gray-400",
];

export default function SpeakerReview({ rawText, onConfirm, onSkip }) {
  const [turns, setTurns] = useState(() => parseSpeakerTurns(rawText));
  const [names, setNames] = useState(() => {
    const map = {};
    for (const t of parseSpeakerTurns(rawText)) if (!(t.label in map)) map[t.label] = t.label;
    return map;
  });

  const uniqueLabels = [...new Set(turns.map((t) => t.label))];
  const colorFor = (label) => PALETTE[uniqueLabels.indexOf(label) % PALETTE.length];

  function updateTurnText(i, text) {
    setTurns((prev) => prev.map((t, idx) => (idx === i ? { ...t, text } : t)));
  }

  function handleMergeUp(i) {
    setTurns((prev) => mergeUp(prev, i));
  }

  function handleConfirm() {
    onConfirm(buildLabeledTranscript(turns, names));
  }

  return (
    <section className="panel p-6 sm:p-8" aria-labelledby="speaker-review-heading">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2 id="speaker-review-heading" className="text-base font-semibold text-gray-900">Speaker Review</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Claude suggested {uniqueLabels.length} speaker{uniqueLabels.length !== 1 ? "s" : ""} from the flow of the conversation.
            This is a best guess, not voice recognition. Rename speakers and fix any wrong breaks, then apply.
          </p>
        </div>
        <button type="button" onClick={onSkip} className="btn-ghost ml-4 whitespace-nowrap text-xs">
          Skip and Keep Original
        </button>
      </div>

      {uniqueLabels.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-3">
          {uniqueLabels.map((label) => (
            <div key={label} className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 text-sm text-gray-700"><span className={`h-2 w-2 rounded-full ${colorFor(label)}`} aria-hidden="true" />{label}</span>
              <span className="text-gray-400" aria-hidden="true">→</span>
              <input
                type="text"
                value={names[label] || label}
                onChange={(e) => setNames((prev) => ({ ...prev, [label]: e.target.value }))}
                placeholder="Real name…"
                aria-label={`Real name for ${label}`}
                className="input w-36 py-1 text-sm"
              />
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1 mb-5 max-h-96 overflow-y-auto pr-1">
        {turns.map((turn, i) => (
          <div key={i}>
            {i > 0 && (
              <div className="flex justify-center -my-1">
                <button
                  onClick={() => handleMergeUp(i)}
                  title="Merge with the turn above (fixes a wrong break)"
                  className="btn-ghost px-2 py-0.5 text-xs text-gray-500"
                >
                  Merge With Turn Above
                </button>
              </div>
            )}
            <div className="flex items-start gap-2 rounded-lg border border-hairline bg-white p-2 focus-within:ring-2 focus-within:ring-obsidian-400">
              <span className="mt-1 flex w-28 flex-shrink-0 items-center gap-1.5 truncate text-xs font-medium text-gray-700">
                <span className={`h-2 w-2 flex-shrink-0 rounded-full ${colorFor(turn.label)}`} aria-hidden="true" />
                {names[turn.label] || turn.label}
              </span>
              <textarea
                value={turn.text}
                onChange={(e) => updateTurnText(i, e.target.value)}
                rows={Math.min(6, Math.max(1, Math.ceil(turn.text.length / 80)))}
                aria-label={`Turn ${i + 1} text`}
                className="flex-1 resize-y border-0 bg-transparent text-sm leading-relaxed focus:outline-none"
              />
            </div>
          </div>
        ))}
      </div>

      <button type="button" onClick={handleConfirm} className="btn-primary h-11 w-full text-base">
        Apply Speaker Labels
      </button>
    </section>
  );
}
