"use client";

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { StepHeader } from "@/components/MeetingDetails";
import { apiFetch } from "@/lib/apiClient";
import { titleFromTranscriptFilename } from "@/lib/transcriptFiles";
import SlideUpload from "@/components/SlideUpload";
import { AlertIcon, CheckCircleIcon, FileIcon, MicIcon, PlusIcon, SearchIcon, Spinner, UploadIcon } from "@/components/icons";

export default function TranscriptInput({
  transcript,
  setTranscript,
  extendedTranscript,
  setExtendedTranscript,
  slides = [],
  setSlides,
  settings,
  model,
  onTitleSuggest,
}) {
  const [isDragging, setIsDragging] = useState(false);
  const [isDraggingExtended, setIsDraggingExtended] = useState(false);
  const [activeTab, setActiveTab] = useState("upload");
  // Display-only: the name of the file each transcript came from, and a
  // plain-language problem with the last file dropped.
  const [fileNames, setFileNames] = useState({ primary: "", extended: "" });
  const [uploadError, setUploadError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [paused, setPaused] = useState(false);
  const [received, setReceived] = useState(false);
  const [voiceImportMode, setVoiceImportMode] = useState("replace");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [showChunks, setShowChunks] = useState(false);
  const [showExtendedPaste, setShowExtendedPaste] = useState(false);
  const fileInputRef = useRef(null);
  const extendedFileInputRef = useRef(null);
  const textAreaRef = useRef(null);
  const pollRef = useRef(null);

  const handleFile = useCallback((file, destination = "primary") => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    if (!file.type.startsWith("text/") && !lowerName.endsWith(".txt") && !lowerName.endsWith(".md")) {
      setUploadError(`“${file.name}” is not a text file. Upload the transcript as a .txt or .md file, or switch to Paste Text and paste it in.`);
      return;
    }
    setUploadError("");
    setFileNames((names) => ({ ...names, [destination === "extended" ? "extended" : "primary"]: file.name }));
    const reader = new FileReader();
    reader.onload = (e) => {
      if (destination === "extended") {
        setExtendedTranscript(e.target.result);
        setShowExtendedPaste(true);
      } else {
        setTranscript(e.target.result);
      }
      if (destination === "primary" && onTitleSuggest) {
        onTitleSuggest(titleFromTranscriptFilename(file.name), { replace: true, source: "file" });
      }
    };
    reader.readAsText(file);
  }, [setExtendedTranscript, setTranscript, onTitleSuggest]);

  const handleFiles = useCallback((files) => {
    const selected = Array.from(files || []).slice(0, 2);
    if (selected[0]) handleFile(selected[0], "primary");
    if (selected[1]) handleFile(selected[1], "extended");
  }, [handleFile]);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  }, [handleFiles]);

  const handleExtendedDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingExtended(false);
    handleFile(e.dataTransfer.files[0], "extended");
  }, [handleFile]);

  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);
  const handleExtendedDragOver = (e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingExtended(true); };
  const handleExtendedDragLeave = (e) => { e.stopPropagation(); setIsDraggingExtended(false); };

  const searchMatches = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const escaped = searchQuery.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "gi");
    const matches = [];
    let match;
    while ((match = regex.exec(transcript))) {
      matches.push({ start: match.index, end: match.index + match[0].length });
    }
    return matches;
  }, [searchQuery, transcript]);

  const transcriptChunks = useMemo(() => buildTranscriptChunks(transcript), [transcript]);

  function applyIncomingTranscript(incoming, title) {
    setFileNames((names) => (voiceImportMode === "extended" && transcript.trim()
      ? { ...names, extended: "Voice Memo transcript" }
      : voiceImportMode === "append" && transcript.trim() ? names : { ...names, primary: "Voice Memo transcript" }));
    if (voiceImportMode === "extended" && transcript.trim()) {
      setExtendedTranscript(incoming);
      setShowExtendedPaste(true);
    } else {
      setTranscript((prev) => {
        if (voiceImportMode === "append" && prev.trim()) {
          return `${prev.trimEnd()}\n\n${incoming}`;
        }
        return incoming;
      });
    }
    if (title && onTitleSuggest) onTitleSuggest(title);
  }

  function startPolling() {
    clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await apiFetch("/api/receive-transcript");
        const data = await res.json();
        if (data.pending) {
          stopWaiting();
          applyIncomingTranscript(data.transcript, data.title);
          setReceived(true);
          setActiveTab("paste");
        }
      } catch {}
    }, 1500);
  }

  function startWaiting() {
    setWaiting(true);
    setPaused(false);
    setReceived(false);
    startPolling();
  }

  function stopWaiting() {
    setWaiting(false);
    setPaused(false);
    clearInterval(pollRef.current);
    pollRef.current = null;
  }

  function pauseWaiting() {
    setPaused(true);
    clearInterval(pollRef.current);
    pollRef.current = null;
  }

  function resumeWaiting() {
    setPaused(false);
    startPolling();
  }

  // Clean up on unmount
  useEffect(() => () => clearInterval(pollRef.current), []);

  function handleTabChange(tab) {
    if (activeTab === "voice" && waiting) stopWaiting();
    setActiveTab(tab);
  }

  const wordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;
  const lineCount = transcript ? transcript.split(/\n/).length : 0;
  const extendedWordCount = extendedTranscript.trim() ? extendedTranscript.trim().split(/\s+/).length : 0;
  const totalWordCount = wordCount + extendedWordCount;

  function jumpToMatch(nextIndex) {
    if (!searchMatches.length) return;
    const bounded = (nextIndex + searchMatches.length) % searchMatches.length;
    setCurrentMatchIndex(bounded);
    setActiveTab("paste");
    requestAnimationFrame(() => {
      const match = searchMatches[bounded];
      textAreaRef.current?.focus();
      textAreaRef.current?.setSelectionRange(match.start, match.end);
    });
  }

  function copyTranscript() {
    navigator.clipboard.writeText(transcript).catch(() => {});
  }

  function tidyTranscript() {
    setTranscript(transcript.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim());
  }

  function deleteChunk(chunk) {
    const before = transcript.slice(0, chunk.start).trimEnd();
    const after = transcript.slice(chunk.end).trimStart();
    setTranscript([before, after].filter(Boolean).join("\n\n"));
  }

  const tabs = [
    { id: "upload", label: "Upload File" },
    { id: "paste", label: "Paste Text" },
    { id: "voice", label: "Voice Memo" },
  ];

  function clearAll() {
    setTranscript("");
    setExtendedTranscript("");
    setShowExtendedPaste(false);
    setFileNames({ primary: "", extended: "" });
    setUploadError("");
  }

  return (
    <section className="panel p-6 sm:p-8" aria-labelledby="step-transcript">
      <StepHeader
        n={2}
        id="step-transcript"
        title="Meeting Transcript"
        description="Upload a transcript file, paste the text, or import a Voice Memo. You can add a second recording of the same meeting."
      />

      <div className="segmented mb-4" role="tablist" aria-label="Transcript source">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => handleTabChange(tab.id)}
            className="segmented-item"
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "upload" && (
        <div className="space-y-3">
          <div
            role="button"
            tabIndex={0}
            aria-label={transcript ? "Replace the transcript file, or select two transcript files" : "Upload a transcript file, or select two transcript files"}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`dropzone flex cursor-pointer flex-col items-center justify-center px-6 text-center ${
              transcript ? "py-6" : "py-12"
            } ${isDragging ? "border-obsidian-400 bg-obsidian-50" : "bg-paper-warm hover:border-gray-400 hover:bg-paper-surface"}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,text/*"
              className="hidden"
              onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }}
            />
            {transcript ? (
              <div className="flex w-full items-center gap-3 text-left">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-hairline bg-white text-gray-600">
                  <FileIcon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-gray-900">{fileNames.primary || "Transcript 1"}</span>
                  <span className="block text-sm text-gray-500 tabular-nums">{wordCount.toLocaleString()} words loaded</span>
                </span>
                <span className="flex-shrink-0 text-sm font-medium text-gray-600">Replace File</span>
              </div>
            ) : (
              <>
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-white text-gray-600">
                  <UploadIcon className="h-5 w-5" />
                </span>
                <p className="text-sm font-medium text-gray-900">{isDragging ? "Drop to Upload" : "Drop a Transcript File Here"}</p>
                <p className="mt-1 text-sm text-gray-500">or <span className="link">Choose a File</span>. Plain text, .txt or .md. Select two files to add a second recording.</p>
              </>
            )}
          </div>

          <div
            role="button"
            tabIndex={0}
            aria-label={extendedTranscript ? "Replace the second transcript file" : "Add a second transcript file"}
            onDrop={handleExtendedDrop}
            onDragOver={handleExtendedDragOver}
            onDragLeave={handleExtendedDragLeave}
            onClick={() => extendedFileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                extendedFileInputRef.current?.click();
              }
            }}
            className={`dropzone flex cursor-pointer items-center gap-3 px-4 py-3 ${
              isDraggingExtended ? "border-obsidian-400 bg-obsidian-50" : "hover:bg-paper-warm"
            }`}
          >
            <input
              ref={extendedFileInputRef}
              type="file"
              accept=".txt,.md,text/*"
              className="hidden"
              onChange={(e) => { handleFile(e.target.files[0], "extended"); e.target.value = ""; }}
            />
            <span className="text-gray-500">{extendedTranscript ? <FileIcon /> : <PlusIcon />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-gray-800">
                {extendedTranscript ? fileNames.extended || "Second transcript" : "Add a Second Recording (Optional)"}
              </span>
              <span className="block text-sm text-gray-500 tabular-nums">
                {extendedTranscript ? `${extendedWordCount.toLocaleString()} words loaded` : "For example, the longer Voice Memos recording of the same meeting"}
              </span>
            </span>
            {extendedTranscript && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setExtendedTranscript("");
                  setFileNames((names) => ({ ...names, extended: "" }));
                }}
                className="btn-ghost text-xs"
              >
                Remove
              </button>
            )}
          </div>

          {uploadError && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
              <AlertIcon className="mt-0.5 h-4 w-4 text-red-600" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      )}

      {activeTab === "paste" && (
        <div className="space-y-3">
          {transcript && (
            <div className="flex flex-wrap items-center gap-1">
              <div className="flex items-center rounded-lg ring-1 ring-inset ring-hairline-strong focus-within:ring-2 focus-within:ring-obsidian-400">
                <SearchIcon className="ml-2.5 h-4 w-4 text-gray-400" />
                <input
                  type="search"
                  aria-label="Search transcript"
                  name="transcriptSearch"
                  autoComplete="off"
                  className="w-36 bg-transparent px-2 py-1.5 text-sm focus:outline-none"
                  placeholder="Search…"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setCurrentMatchIndex(0);
                  }}
                />
                <span className="border-l border-hairline px-2 text-xs text-gray-500 tabular-nums" aria-live="polite">
                  {searchMatches.length ? currentMatchIndex + 1 : 0}/{searchMatches.length}
                </span>
              </div>
              <button type="button" onClick={() => jumpToMatch(currentMatchIndex - 1)} disabled={!searchMatches.length} className="btn-ghost text-xs">Previous</button>
              <button type="button" onClick={() => jumpToMatch(currentMatchIndex + 1)} disabled={!searchMatches.length} className="btn-ghost text-xs">Next</button>
              <span className="mx-1 h-4 w-px bg-hairline" aria-hidden="true" />
              <button type="button" onClick={copyTranscript} className="btn-ghost text-xs">Copy</button>
              <button type="button" onClick={tidyTranscript} className="btn-ghost text-xs">Tidy</button>
              <button type="button" onClick={() => setShowChunks((v) => !v)} aria-pressed={showChunks} className="btn-ghost text-xs">
                {showChunks ? "Hide Chunks" : "Show Chunks"}
              </button>
            </div>
          )}
          <div>
            {(showExtendedPaste || extendedTranscript) && (
              <label htmlFor="transcript-primary" className="label">Transcript 1</label>
            )}
            <textarea
              id="transcript-primary"
              name="transcript"
              aria-label={showExtendedPaste || extendedTranscript ? undefined : "Meeting transcript"}
              ref={textAreaRef}
              className="input resize-y font-mono text-xs leading-relaxed"
              rows={showExtendedPaste || extendedTranscript ? 10 : 14}
              placeholder="Paste the meeting transcript here…"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
            />
          </div>
          {!showExtendedPaste && !extendedTranscript && (
            <button type="button" onClick={() => setShowExtendedPaste(true)} className="btn-ghost -ml-2 text-sm">
              <PlusIcon />
              Add Second Transcript
            </button>
          )}
          {(showExtendedPaste || extendedTranscript) && (
            <div className="subpanel p-4">
              <div className="mb-2 flex items-start justify-between gap-3">
                <div>
                  <label htmlFor="transcript-extended" className="label mb-0">Transcript 2</label>
                  <p className="text-sm text-gray-500">A second recording of the same meeting, such as a longer Voice Memos transcript</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setExtendedTranscript("");
                    setShowExtendedPaste(false);
                    setFileNames((names) => ({ ...names, extended: "" }));
                  }}
                  className="btn-ghost text-xs"
                >
                  Remove
                </button>
              </div>
              <textarea
                id="transcript-extended"
                name="extendedTranscript"
                className="input resize-y font-mono text-xs leading-relaxed"
                rows={8}
                placeholder="Paste the second transcript here…"
                value={extendedTranscript}
                onChange={(e) => setExtendedTranscript(e.target.value)}
              />
              <p className="mt-2 text-xs text-gray-500 tabular-nums">{extendedWordCount.toLocaleString()} words</p>
            </div>
          )}
          {showChunks && transcriptChunks.length > 0 && (
            <div className="subpanel max-h-72 space-y-2 overflow-y-auto p-3">
              {transcriptChunks.slice(0, 24).map((chunk, index) => (
                <div key={`${chunk.start}-${chunk.end}`} className="flex items-start gap-3 rounded-md border border-hairline bg-white p-2">
                  <div className="w-8 pt-0.5 font-mono text-xs text-gray-500 tabular-nums">{index + 1}</div>
                  <p className="flex-1 break-words text-xs leading-relaxed text-gray-700">{chunk.preview}</p>
                  <button type="button" onClick={() => deleteChunk(chunk)} className="btn-ghost text-xs text-red-700 hover:text-red-800">
                    Delete
                  </button>
                </div>
              ))}
              {transcriptChunks.length > 24 && (
                <p className="px-1 text-xs text-gray-500">Showing the first 24 of {transcriptChunks.length} chunks</p>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === "voice" && (
        <div className="dropzone flex flex-col items-center justify-center gap-4 bg-paper-warm px-6 py-10 text-center" aria-live="polite">
          {received ? (
            <div>
              <div className="mb-1 flex items-center justify-center gap-2 text-gray-900">
                <CheckCircleIcon className="h-5 w-5 text-obsidian-600" />
                <span className="text-sm font-medium">Transcript Received</span>
              </div>
              <p className="text-sm text-gray-500 tabular-nums">{totalWordCount.toLocaleString()} words loaded. Open Paste Text to review it.</p>
            </div>
          ) : waiting ? (
            <div>
              <div className="mb-2 flex items-center justify-center gap-2 text-gray-900">
                {paused ? <MicIcon className="h-5 w-5 text-gray-500" /> : <Spinner className="h-4 w-4 text-obsidian-600" />}
                <span className="text-sm font-medium">{paused ? "Waiting Is Paused" : "Waiting for Voice Memo…"}</span>
              </div>
              <p className="mb-4 text-sm text-gray-500">Run your Voice Memos Shortcut to send the transcript here.</p>
              <div className="flex items-center justify-center gap-2">
                {paused ? (
                  <button type="button" onClick={resumeWaiting} className="btn-primary">Resume</button>
                ) : (
                  <button type="button" onClick={pauseWaiting} className="btn-secondary">Pause</button>
                )}
                <button type="button" onClick={stopWaiting} className="btn-secondary">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-white text-gray-600">
                <MicIcon className="h-5 w-5" />
              </span>
              <p className="text-sm font-medium text-gray-900">Import From Voice Memos</p>
              <p className="mt-1 text-sm text-gray-500">Choose where the incoming transcript should go.</p>
              <div className="segmented my-4" role="group" aria-label="Where to put the Voice Memo">
                {[
                  { id: "replace", label: "Replace Transcript 1" },
                  { id: "extended", label: "Use as Transcript 2" },
                  { id: "append", label: "Add to Transcript 1" },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={voiceImportMode === option.id}
                    onClick={() => setVoiceImportMode(option.id)}
                    className="segmented-item text-xs"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={startWaiting} className="btn-primary">
                Wait for Voice Memo
              </button>
            </div>
          )}
        </div>
      )}

      {transcript && activeTab !== "voice" && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm text-gray-500 tabular-nums">
            {extendedTranscript
              ? `${totalWordCount.toLocaleString()} words across 2 transcripts`
              : `${wordCount.toLocaleString()} words, ${lineCount.toLocaleString()} lines, ${transcriptChunks.length.toLocaleString()} ${transcriptChunks.length === 1 ? "chunk" : "chunks"}`}
          </p>
          <button type="button" onClick={clearAll} className="btn-ghost text-xs">
            Clear All
          </button>
        </div>
      )}

      {setSlides && settings && (
        <SlideUpload slides={slides} setSlides={setSlides} settings={settings} model={model} />
      )}
    </section>
  );
}

function buildTranscriptChunks(text) {
  if (!text.trim()) return [];
  const chunks = [];
  const regex = /\S[\s\S]*?(?=\n\s*\n|$)/g;
  let match;
  while ((match = regex.exec(text))) {
    const content = match[0].trim();
    if (!content) continue;
    chunks.push({
      start: match.index,
      end: match.index + match[0].length,
      preview: content.length > 220 ? `${content.slice(0, 220).trimEnd()}…` : content,
    });
  }
  return chunks;
}
