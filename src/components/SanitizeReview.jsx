"use client";

import { useState } from "react";

// The types a remembered "not sensitive" choice applies to. Everything else is
// a deterministic identifier and is asked about every time.
const GUESSED_TYPES = new Set(["person", "org", "location", "name"]);

// Certain identifiers first, then the typed guesses, then capitalized terms
// the local pass could not classify. The last group is where an ordinary
// word is most likely, so it is the group worth reading for rows to uncheck.
const TYPE_ORDER = ["email", "phone", "id", "secret", "url", "ip", "address", "person", "org", "location", "name"];
const typeRank = (type) => {
  const rank = TYPE_ORDER.indexOf(type);
  return rank === -1 ? TYPE_ORDER.length : rank;
};

const plural = (count, word) => `${count} ${word}${count !== 1 ? "s" : ""}`;

export default function SanitizeReview({ detected, savedReplacements, remembered, onConfirm, onSkip }) {
  const [items, setItems] = useState(() => detected
    .map((d, order) => ({ ...d, order, enabled: true, saveToList: false, restored: d.text }))
    .sort((a, b) => typeRank(a.type) - typeRank(b.type) || a.order - b.order)
  );
  // On by default: the point of the card is to be asked once per term.
  const [remember, setRemember] = useState(true);

  function update(i, field, value) {
    setItems((prev) => prev.map((item, idx) => idx === i ? { ...item, [field]: value } : item));
  }

  function handleConfirm() {
    const confirmed = items.filter((i) => i.enabled);
    const toSave = items.filter((i) => i.enabled && i.saveToList);
    onConfirm(confirmed, toSave, { remember, reviewed: items });
  }

  const activeCount = items.filter((i) => i.enabled).length;
  const autoAnonymized = remembered?.anonymized || 0;
  const autoIgnored = remembered?.ignored || 0;
  const uncheckedGuesses = items.filter((i) => !i.enabled && GUESSED_TYPES.has(i.type)).length;
  const unclassified = items.filter((i) => i.type === "name").length;

  return (
    <section className="panel p-6 sm:p-8" aria-labelledby="privacy-review-heading">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2 id="privacy-review-heading" className="text-base font-semibold text-gray-900">Privacy Review</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Found {detected.length} new term{detected.length !== 1 ? "s" : ""} to anonymize before anything is sent.
            Use “Restored As” to fix spellings, since that is what appears in your final note.
          </p>
          {unclassified > 0 && (
            <p className="mt-1.5 text-sm text-gray-500" data-testid="name-hint">
              {plural(unclassified, "row")} marked <span className="font-medium">name</span> at the end {unclassified !== 1 ? "are" : "is a"} capitalized
              {unclassified !== 1 ? " terms" : " term"} that may be a person, company, or site. Uncheck any that are ordinary words.
            </p>
          )}
          {(autoAnonymized > 0 || autoIgnored > 0) && (
            <p className="mt-1.5 text-sm text-gray-500" data-testid="remembered-summary">
              Already decided, so not shown:{" "}
              {[
                autoAnonymized > 0 ? `${plural(autoAnonymized, "term")} anonymized automatically` : null,
                autoIgnored > 0 ? `${plural(autoIgnored, "term")} you marked not sensitive left as written` : null,
              ].filter(Boolean).join(", ")}.
            </p>
          )}
        </div>
        <button
          onClick={() => {
            if (window.confirm("Generate with these detected sensitive terms still visible to the AI? This bypasses the privacy filter for this request.")) onSkip();
          }}
          className="btn-ghost ml-4 whitespace-nowrap text-xs text-red-700 hover:text-red-800"
        >
          Skip Privacy Filter…
        </button>
      </div>

      {savedReplacements.length > 0 && (
        <div className="subpanel mb-4 p-3">
          <p className="mb-1.5 text-sm font-medium text-gray-700">Already in Your List</p>
          <div className="flex flex-wrap gap-1.5">
            {savedReplacements.map((r) => (
              <span key={r.original} className="tag-chip gap-1 bg-white ring-1 ring-hairline">
                {r.original} → <span className="font-mono">{r.alias}</span>{r.restored && r.restored !== r.original ? ` → ${r.restored}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {items.length > 0 ? (
        <div className="space-y-2 mb-5">
          <div className="grid grid-cols-[auto_1fr_auto_auto_auto] items-center gap-x-2 px-1 text-xs font-medium text-gray-500">
            <span></span>
            <span>Detected</span>
            <span>Alias Sent to the AI</span>
            <span>Restored As</span>
            <span title="Always use this exact alias. Added to Privacy Replacements in Settings.">Fixed Alias</span>
          </div>
          {items.map((item, i) => (
            <div
              key={i}
              className={`grid grid-cols-[auto_1fr_auto_auto_auto] gap-x-2 items-center p-2.5 rounded-lg border transition-colors ${
                item.enabled ? "bg-white border-hairline" : "bg-paper-warm border-hairline opacity-60"
              }`}
            >
              <input
                type="checkbox"
                checked={item.enabled}
                onChange={() => update(i, "enabled", !item.enabled)}
                aria-label={`Anonymize ${item.text}`}
                className="w-4 h-4 rounded accent-obsidian-600"
              />
              <div className="min-w-0 break-words">
                <span className="text-sm font-medium text-gray-800">{item.text}</span>
                <span className="ml-2 text-xs text-gray-500">{item.type}</span>
              </div>
              <input
                type="text"
                value={item.alias}
                onChange={(e) => update(i, "alias", e.target.value)}
                disabled={!item.enabled}
                title="Placeholder sent to the AI"
                aria-label={`Alias for ${item.text}`}
                className="input w-40 py-1 font-mono text-xs disabled:opacity-40"
              />
              <input
                type="text"
                value={item.restored}
                onChange={(e) => update(i, "restored", e.target.value)}
                disabled={!item.enabled}
                title="Correct spelling. This is what appears in your notes."
                aria-label={`Restored spelling for ${item.text}`}
                className={`input w-32 py-1 text-xs disabled:opacity-40 ${
                  item.restored !== item.text ? "bg-obsidian-50" : ""
                }`}
              />
              <input
                type="checkbox"
                checked={item.saveToList}
                onChange={() => update(i, "saveToList", !item.saveToList)}
                disabled={!item.enabled}
                title="Always use this exact alias. Added to Privacy Replacements in Settings."
                aria-label={`Always use this alias for ${item.text}`}
                className="w-4 h-4 rounded accent-obsidian-600 disabled:opacity-40"
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-500 mb-5">No new terms detected beyond your saved list.</p>
      )}

      <label className="subpanel mb-4 flex cursor-pointer items-start gap-3 p-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 rounded accent-obsidian-600"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />
        <span>
          <span className="block text-sm font-medium text-gray-800">Remember these choices and only ask about new terms</span>
          <span className="mt-0.5 block text-sm text-gray-500">
            Checked terms are anonymized automatically from now on, under a new random alias each time.
            Unchecked names, companies, and places are treated as not sensitive and not asked about again.
            Emails, phone numbers, and other identifiers are always asked about.
            Choices are kept in your browser and glossary file, never sent to an AI, and can be removed in Settings.
          </span>
          {remember && uncheckedGuesses > 0 && (
            <span className="block text-xs text-amber-700 mt-1" data-testid="ignore-warning">
              {plural(uncheckedGuesses, "unchecked term")} will be sent as written on every future request.
            </span>
          )}
        </span>
      </label>

      <button type="button" onClick={handleConfirm} className="btn-primary h-11 w-full text-base">
        {activeCount > 0 ? `Anonymize ${activeCount} Term${activeCount !== 1 ? "s" : ""} & Generate` : "Generate Without Anonymizing"}
      </button>
    </section>
  );
}
