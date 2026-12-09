"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { findExactMeetingNote } from "@/lib/transcriptFiles";
import { CheckIcon, SearchIcon, Spinner } from "@/components/icons";

function isRollupOrMapping(note) {
  const name = String(note?.filename || "").toLowerCase();
  return name === "customer facts & callouts.md"
    || name.includes("customer site mapping")
    || name.includes("customer & site mapping");
}

export default function ExistingNoteSelector({
  vaultPath,
  folderPath,
  meetingTitle,
  updateMode,
  onUpdateModeChange,
  selectedNote,
  onSelect,
}) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [ignoredExactMatch, setIgnoredExactMatch] = useState("");
  const exactMatchKey = `${folderPath || ""}\n${meetingTitle || ""}`;

  useEffect(() => {
    if (!vaultPath) {
      setNotes([]);
      setError(null);
      return;
    }

    let canceled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ vaultPath, folderPath: folderPath || "", allTime: "true" });
    apiFetch(`/api/notes?${params}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Failed to load existing notes");
        return (data.notes || []).filter((note) => note.source === "obsidian" && !isRollupOrMapping(note));
      })
      .then((nextNotes) => {
        if (!canceled) setNotes(nextNotes);
      })
      .catch((fetchError) => {
        if (!canceled) setError(fetchError.message);
      })
      .finally(() => {
        if (!canceled) setLoading(false);
      });

    return () => { canceled = true; };
  }, [vaultPath, folderPath]);

  useEffect(() => {
    if (!meetingTitle || ignoredExactMatch === exactMatchKey) return;
    const match = findExactMeetingNote(notes, meetingTitle);
    if (!match || selectedNote?.relativePath === match.relativePath) return;
    onUpdateModeChange(true);
    onSelect(match);
  }, [exactMatchKey, ignoredExactMatch, meetingTitle, notes, onSelect, onUpdateModeChange, selectedNote]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return notes;
    return notes.filter((note) => `${note.filename} ${note.title}`.toLowerCase().includes(query));
  }, [notes, search]);

  function setMode(nextMode) {
    onUpdateModeChange(nextMode);
    if (!nextMode) {
      setIgnoredExactMatch(exactMatchKey);
      onSelect(null);
    } else {
      setIgnoredExactMatch("");
    }
  }

  const wasExactMatch = selectedNote && findExactMeetingNote([selectedNote], meetingTitle);

  return (
    <section className="subpanel px-5 py-4" aria-labelledby="save-mode-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="save-mode-heading" className="text-sm font-medium text-gray-900">New or Existing Note</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Create a new note, or rebuild an older meeting note in the current format.
          </p>
        </div>
        <div className="segmented" role="group" aria-label="Save mode">
          <button type="button" onClick={() => setMode(false)} aria-pressed={!updateMode} className="segmented-item">
            New Note
          </button>
          <button type="button" onClick={() => setMode(true)} aria-pressed={!!updateMode} className="segmented-item">
            Update Existing
          </button>
        </div>
      </div>

      {updateMode && (
        <div className="mt-4 space-y-3">
          <p className="notice">
            The note you pick is used as a second source and backed up. It is only replaced after you review and save the new version.
          </p>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              name="noteSearch"
              aria-label="Search notes in this folder"
              autoComplete="off"
              className="input pl-9"
              placeholder="Search notes in this folder…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          {loading ? (
            <p className="flex items-center gap-2 text-sm text-gray-500" role="status"><Spinner /> Loading notes…</p>
          ) : error ? (
            <p role="alert" className="text-sm text-red-700">Couldn’t load notes from this folder: {error}. Check the folder still exists, or choose another folder above.</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-gray-500">{search ? `No notes match “${search}”.` : "This folder has no meeting notes yet. Choose another folder, or switch to New Note."}</p>
          ) : (
            <ul className="max-h-56 divide-y divide-hairline overflow-y-auto rounded-lg border border-hairline">
              {filtered.map((note) => {
                const selected = selectedNote?.relativePath === note.relativePath;
                return (
                  <li key={note.relativePath}>
                    <button
                      type="button"
                      onClick={() => onSelect(note)}
                      aria-pressed={selected}
                      className={`flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm transition-colors duration-150 ${selected ? "bg-obsidian-50 text-gray-900" : "bg-white text-gray-700 hover:bg-paper-warm"}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate ${selected ? "font-medium" : ""}`}>{note.filename}</span>
                        {note.date && <span className="mt-0.5 block text-xs text-gray-500 tabular-nums">{note.date}</span>}
                      </span>
                      {selected && <CheckIcon className="h-4 w-4 text-obsidian-700" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {selectedNote && (
            <div className="space-y-1 text-sm text-gray-600">
              {wasExactMatch && <p>A note with this exact title already exists, so Update Existing was selected for you.</p>}
              <p className="flex min-w-0 items-center gap-1.5">Updating <span className="truncate font-mono text-xs text-gray-800">{selectedNote.relativePath}</span></p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
