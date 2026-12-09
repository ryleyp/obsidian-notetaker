"use client";

import { useState, useEffect, useMemo } from "react";
import Header from "@/components/Header";
import SettingsPanel from "@/components/SettingsPanel";
import MeetingDetails, { StepHeader } from "@/components/MeetingDetails";
import TranscriptInput from "@/components/TranscriptInput";
import FolderSelector from "@/components/FolderSelector";
import ExistingNoteSelector from "@/components/ExistingNoteSelector";
import NotesPreview from "@/components/NotesPreview";
import EmailThreadNote from "@/components/EmailThreadNote";
import AccountStatus from "@/components/AccountStatus";
import SystemLinkStatus from "@/components/SystemLinkStatus";
import CSMActivityReport from "@/components/CSMActivityReport";
import GoalReview from "@/components/GoalReview";
import HealthScore from "@/components/HealthScore";
import StakeholderMap from "@/components/StakeholderMap";
import SanitizeReview from "@/components/SanitizeReview";
import RememberedPrivacyNote from "@/components/RememberedPrivacyNote";
import SpeakerReview from "@/components/SpeakerReview";
import ModelPicker from "@/components/ModelPicker";
import RunModePicker from "@/components/RunModePicker";
import NoteComparisonPanel from "@/components/NoteComparisonPanel";
import DraftRestoreList from "@/components/DraftRestoreList";
import { AlertIcon, ArrowRightIcon, CheckCircleIcon, CheckIcon, ChevronDownIcon, PathCrumbs, Spinner } from "@/components/icons";
import { titleCase } from "@/components/titleCase";
import { runMode as runModeSpec } from "@/lib/runModes";
import { looksSpeakerLabeled } from "@/lib/speakers";
import { detectAccount } from "@/lib/accounts";
import { AUTO_MODEL, defaultReviewModel, estimateUsage, modelDisplayName, resolveAutoModel } from "@/lib/models";
import { useAppSettings } from "@/hooks/useAppSettings";
import { useSpeakerDetection } from "@/hooks/useSpeakerDetection";
import { useSanitizeReview } from "@/hooks/useSanitizeReview";
import { useNoteGeneration } from "@/hooks/useNoteGeneration";
import { useNoteSaving } from "@/hooks/useNoteSaving";

// Turns a generation error into a plain headline, what it means, and the
// one thing to do next. Display only: the error itself is unchanged.
function errorAdvice(message = "") {
  const text = String(message);
  if (/api key/i.test(text)) {
    return {
      title: "Add an API Key to Generate Notes",
      body: "The app needs an Anthropic or OpenAI API key before it can write notes. Add one in Settings, or set it in .env.local, then generate again.",
      action: "settings",
    };
  }
  if (/canceled|cancelled/i.test(text)) {
    return {
      title: "Generation Canceled",
      body: "Nothing was saved. Your transcript, folder and settings are still here, so you can generate again when ready.",
      action: "retry",
    };
  }
  if (/privacy check|sensitivity scan/i.test(text)) {
    return {
      title: "The Privacy Check Needs Another Pass",
      body: text,
      action: "retry",
    };
  }
  if (/failed to fetch|network|ended before completion|timed? ?out|ECONN|503|502|overloaded/i.test(text)) {
    return {
      title: "The Connection Dropped Before the Notes Finished",
      body: "This is usually temporary. Check that the app is still running and you are online, then try again. Your inputs are still here.",
      detail: text,
      action: "retry",
    };
  }
  return {
    title: "Notes Could Not Be Generated",
    body: "Try again. If the same message comes back, check your API key and model in Settings.",
    detail: text,
    action: "retry",
  };
}

function ErrorCard({ message, onRetry, onSettings }) {
  const advice = errorAdvice(message);
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50/60 p-5">
      <div className="flex items-start gap-3">
        <AlertIcon className="mt-0.5 h-5 w-5 text-red-600" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-red-900">{advice.title}</h3>
          <p className="mt-1 text-sm text-red-800">{advice.body}</p>
          {advice.detail && advice.detail !== advice.body && (
            <p className="mt-2 break-words font-mono text-xs text-red-700">{advice.detail}</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {advice.action === "settings" ? (
              <>
                <button type="button" onClick={onSettings} className="btn-primary">Open Settings</button>
                <button type="button" onClick={onRetry} className="btn-secondary">Try Again</button>
              </>
            ) : (
              <>
                <button type="button" onClick={onRetry} className="btn-primary">Try Again</button>
                <button type="button" onClick={onSettings} className="btn-secondary">Open Settings</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// The wait between pressing Generate and the first words of the note. Each
// step reflects real state: the privacy scan, then the model call.
function ProcessingPanel({ phase, modelLabel, folder, onCancel }) {
  const steps = [
    { id: "scan", label: "Checking for Sensitive Terms", detail: "Names and identifiers are replaced before anything leaves this computer" },
    { id: "write", label: `Writing Notes With ${modelLabel}`, detail: "Usually under a minute. The note appears here as it is written." },
    { id: "review", label: "Ready to Review", detail: "Nothing is saved until you choose Save to Obsidian" },
  ];
  const activeIndex = phase === "scan" ? 0 : 1;
  const progress = phase === "scan" ? 20 : 55;
  return (
    <section className="panel p-6 sm:p-8" aria-labelledby="processing-heading" aria-live="polite" aria-busy="true">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="processing-heading" className="text-base font-semibold text-gray-900">Generating Your Meeting Notes</h2>
          <p className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-sm text-gray-500">
            Saving to <PathCrumbs path={folder} />
          </p>
        </div>
        {phase === "write" && onCancel && (
          <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
        )}
      </div>

      <div
        className="relative mb-6 h-1 overflow-hidden rounded-full bg-paper-surface"
        role="progressbar"
        aria-label="Generation progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <div className="absolute inset-y-0 left-0 rounded-full bg-obsidian-400 transition-[width] duration-500 ease-calm" style={{ width: `${progress}%` }} />
        <div className="progress-indeterminate absolute inset-y-0 left-0 w-1/3 rounded-full bg-white/50" />
      </div>

      <ol className="space-y-4">
        {steps.map((step, index) => {
          const state = index < activeIndex ? "done" : index === activeIndex ? "active" : "pending";
          return (
            <li key={step.id} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-5 w-5 items-center justify-center">
                {state === "done" ? (
                  <CheckCircleIcon className="h-5 w-5 text-obsidian-600" />
                ) : state === "active" ? (
                  <Spinner className="h-4 w-4 text-obsidian-600" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-gray-300" />
                )}
              </span>
              <span>
                <span className={`block text-sm ${state === "pending" ? "text-gray-500" : "font-medium text-gray-900"}`}>
                  {step.label}{state === "active" ? "…" : ""}
                </span>
                {state !== "pending" && <span className="block text-sm text-gray-500">{step.detail}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function runModeLabel(id) {
  return runModeSpec(id)?.label || "Quick";
}

export default function Home() {
  const [mode, setMode] = useState("new");

  // Meeting inputs
  const [meetingTitle, setMeetingTitle] = useState("");
  const [transcript, setTranscript] = useState("");
  const [extendedTranscript, setExtendedTranscript] = useState("");
  const [meetingContext, setMeetingContext] = useState("");
  // Slide screenshots, each already read into text by the vision pass.
  const [slides, setSlides] = useState([]);
  const [selectedFolder, setSelectedFolder] = useState("");
  const [updateExisting, setUpdateExisting] = useState(false);
  const [existingNote, setExistingNote] = useState(null);
  const [model, setModel] = useState(AUTO_MODEL);
  const [runMode, setRunMode] = useState("quick");
  // null = "follow the primary model's usual alternate provider"; once the
  // CSM picks a reviewer explicitly, that choice sticks even if the primary
  // model changes later.
  const [reviewModelOverride, setReviewModelOverride] = useState(null);
  const [includeFollowUp, setIncludeFollowUp] = useState(false);
  const [followUpAudience, setFollowUpAudience] = useState("customer");
  const [followUpTone, setFollowUpTone] = useState("warm-professional");

  const meeting = {
    transcript,
    extendedTranscript,
    meetingTitle,
    meetingContext,
    slides,
    selectedFolder,
    existingNote,
    followUp: {
      enabled: includeFollowUp,
      audience: followUpAudience,
      tone: followUpTone,
    },
  };

  const {
    settings,
    showSettings,
    setShowSettings,
    initialModel,
    saveSettings,
    updateAccounts,
    applySettingsPatch,
  } = useAppSettings({
    onSettingsSaved: (nextSettings) => {
      setModel(nextSettings.model || AUTO_MODEL);
      setSelectedFolder("");
      setExistingNote(null);
    },
  });

  const saving = useNoteSaving({ settings, meeting });

  // Every configured account except the one this note is about. A scorecard
  // session note that names another customer outside its cross-account
  // section is how one account's facts end up in another account's deck.
  const otherAccountNames = useMemo(() => {
    const configured = settings.accounts || [];
    const selected = detectAccount(selectedFolder, configured).name;
    return configured
      .map((account) => account?.name)
      .filter((name) => name && name !== "Internal" && name !== selected);
  }, [settings.accounts, selectedFolder]);

  const generation = useNoteGeneration({ settings, model, meeting });

  // null = "follow the primary model's usual alternate provider"; once the
  // CSM picks a reviewer explicitly, that choice sticks even if the primary
  // model changes later. Computed here (not just where it's displayed) so
  // the actual generate() call uses the same reviewer the picker shows.
  const resolvedNoteModel = resolveAutoModel(model, { apiKey: settings.apiKey, openaiApiKey: settings.openaiApiKey });
  const reviewModel = reviewModelOverride || defaultReviewModel(resolvedNoteModel, settings);

  const sanitize = useSanitizeReview({
    settings,
    model,
    applySettingsPatch,
    onScanSkipped: generation.setProcessError,
    actions: {
      generate: (replacements) => generation.generate(replacements, { onSaved: saving.clearSaved, runMode, reviewModel }),
      saveTranscript: (replacements) => saving.saveTranscript(replacements),
    },
  });

  const speakers = useSpeakerDetection({
    settings,
    onConfirm: (labeledText) => setTranscript(labeledText),
  });

  // Apply the model persisted in settings once it has loaded.
  useEffect(() => {
    if (initialModel) setModel(initialModel);
  }, [initialModel]);



  // Editing the source invalidates a previous transcript-only save.
  const { clearTranscriptSaved } = saving;
  useEffect(() => {
    clearTranscriptSaved();
  }, [transcript, extendedTranscript, meetingTitle, clearTranscriptSaved]);

  async function handleProcess() {
    if (!transcript.trim()) return;
    if (!settings.vaultPath) { setShowSettings(true); return; }
    generation.setProcessError(null);
    generation.setNotes("");
    saving.clearSaved();
    sanitize.reset();
    await sanitize.run("generate", meeting);
  }

  async function handleSaveTranscriptButton() {
    if (!transcript.trim()) return;
    if (!settings.vaultPath) { setShowSettings(true); return; }
    saving.clearTranscriptSaved();
    sanitize.reset();
    await sanitize.run("saveTranscript", meeting);
  }

  function handleNotesChange(nextNotes) {
    generation.editNotes(nextNotes, { onSaved: saving.clearSaved });
  }

  function handleNewNote() {
    setTranscript("");
    setExtendedTranscript("");
    setMeetingContext("");
    setSlides([]);
    setMeetingTitle("");
    setIncludeFollowUp(false);
    setFollowUpAudience("customer");
    setFollowUpTone("warm-professional");
    setUpdateExisting(false);
    setExistingNote(null);
    generation.reset();
    saving.reset();
    sanitize.reset();
    speakers.reset();
  }

  function handleModeChange(newMode) {
    setMode(newMode);
    setShowSettings(false);
  }

  // Reads from the model spec, so a model that is no longer offered in the
  // picker still shows its own name rather than defaulting to "Claude".
  const modelLabel = modelDisplayName(model);
  const noteEstimateSources = [{ title: meetingTitle, content: [transcript, extendedTranscript, meetingContext, ...slides.map((slide) => slide.text), existingNote?.content].filter(Boolean).join("\n\n") }];
  const estimatedNoteCost = estimateUsage(noteEstimateSources, resolvedNoteModel).cost;
  const estimatedAlternateNoteCost = estimateUsage(noteEstimateSources, reviewModel).cost;
  const canProcess = transcript.trim().length > 0
    && (!updateExisting || !!existingNote)
    && !generation.processing
    && !sanitize.sanitizing;

  const busy = generation.processing || sanitize.sanitizing;
  const processingPhase = sanitize.sanitizing ? "scan" : generation.processing ? "write" : null;

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow">
        Skip to Content
      </a>
      <Header
        onSettingsClick={() => setShowSettings((v) => !v)}
        isSettingsOpen={showSettings}
        mode={mode}
        onModeChange={handleModeChange}
      />

      <main id="main" className="mx-auto w-full max-w-[760px] flex-1 space-y-6 px-4 py-10 sm:px-6 sm:py-12">
        {showSettings && (
          <SettingsPanel
            settings={settings}
            onSave={saveSettings}
            onClose={() => setShowSettings(false)}
          />
        )}

        {/* ── Email Thread mode ── */}
        {mode === "email" && (
          <EmailThreadNote
            key="email"
            variant="email"
            settings={settings}
            onSettingsPatch={applySettingsPatch}
            onSettingsClick={() => setShowSettings(true)}
          />
        )}

        {/* ── Teams Thread mode: same pipeline, simpler note ── */}
        {mode === "teams" && (
          <EmailThreadNote
            key="teams"
            variant="teams"
            settings={settings}
            onSettingsPatch={applySettingsPatch}
            onSettingsClick={() => setShowSettings(true)}
          />
        )}

        {/* ── Performance goals mode ── */}
        {mode === "goals" && (
          <GoalReview settings={settings} onSettingsClick={() => setShowSettings(true)} />
        )}

        {/* ── Account Status mode ── */}
        {mode === "status" && (
          <AccountStatus settings={settings} onSettingsClick={() => setShowSettings(true)} />
        )}

        {/* ── Customer & Site Mapping mode ── */}
        {mode === "mapping" && (
          <StakeholderMap
            settings={settings}
            onSettingsPatch={applySettingsPatch}
            onSettingsClick={() => setShowSettings(true)}
          />
        )}

        {/* ── SystemLink Status mode ── */}
        {mode === "sl-status" && (
          <SystemLinkStatus settings={settings} onSettingsClick={() => setShowSettings(true)} onSettingsPatch={applySettingsPatch} />
        )}

        {/* ── CSM EA Activity Report mode ── */}
        {mode === "csm-activity" && (
          <CSMActivityReport
            settings={settings}
            onAccountsUpdate={updateAccounts}
            onSettingsClick={() => setShowSettings(true)}
          />
        )}

        {/* ── Customer Health Score mode ── */}
        {mode === "health-score" && (
          <HealthScore settings={settings} onSettingsClick={() => setShowSettings(true)} />
        )}

        {/* ── New Note mode ── */}
        {mode === "new" && (
          generation.notes ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                  <h1 className="text-2xl font-semibold text-gray-900">
                    {generation.processing ? "Writing Your Notes" : saving.saved ? "Note Saved" : "Review Your Notes"}
                  </h1>
                  <p className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-sm text-gray-500">
                    {saving.saved && saving.savedPath ? (
                      <>Filed in <PathCrumbs path={saving.savedPath.includes("/") ? saving.savedPath.slice(0, saving.savedPath.lastIndexOf("/")) : ""} /></>
                    ) : (
                      <>Account folder <PathCrumbs path={selectedFolder} /></>
                    )}
                  </p>
                </div>
                <button type="button" onClick={handleNewNote} className="btn-secondary">Start a New Note</button>
              </div>
              {generation.privacyRepairs?.email > 0 && !generation.processing && (
                <p className="notice">
                  {generation.privacyRepairs.email} email address{generation.privacyRepairs.email === 1 ? " was" : "es were"} not caught in Privacy Review, so {generation.privacyRepairs.email === 1 ? "it was" : "they were"} replaced
                  with a placeholder before sending and put back in these notes. {generation.privacyRepairs.email === 1 ? "It was" : "They were"} never sent.
                </p>
              )}
              <NotesPreview
                notes={generation.notes}
                onSave={() => saving.saveNote(generation.notes)}
                onNotesChange={handleNotesChange}
                saving={saving.saving}
                saved={saving.saved}
                savedPath={saving.savedPath}
                streaming={generation.processing}
                onCancel={generation.cancel}
                onRetry={() => generation.retry({ onSaved: saving.clearSaved })}
                canRetry={!generation.processing}
                todosSaved={saving.todosSaved}
                todoistSaved={saving.todoistSaved}
                sfdcReportSaved={saving.sfdcReportSaved}
                customerFactsSaved={saving.customerFactsSaved}
                updatedExisting={saving.updatedExisting}
                backupPath={saving.backupPath}
                ownerNames={settings.ownerNames || []}
                todoistCompletions={saving.todoistCompletions}
                onCloseTodoistTasks={saving.closeTodoistCompletions}
                closingTodoist={saving.closingTodoist}
                ownerPronouns={settings.ownerPronouns || ""}
                otherAccounts={otherAccountNames}
                updatingExisting={!!existingNote}
                cost={generation.noteCost}
                sourceBundle={generation.sourceBundle}
                onRegenerate={(instruction) => generation.regenerate(instruction, { onSaved: saving.clearSaved })}
                regenerating={generation.regenerating}
                regenerateError={generation.regenerateError}
                onGenerateFollowUp={generation.generateFollowUp}
                followUpDraft={generation.followUpDraft}
                followUpLoading={generation.followUpLoading}
                followUpError={generation.followUpError}
                followUpCost={generation.followUpCost}
                onSaveFollowUp={generation.saveFollowUp}
                followUpSaving={generation.followUpSaving}
                followUpSavedPath={generation.followUpSavedPath}
                followUpSaveError={generation.followUpSaveError}
                modelLabel={modelLabel}
              />
              {!generation.processing && (
                <NoteComparisonPanel
                  current={generation.notes}
                  alternative={generation.alternative}
                  loading={generation.alternativeLoading}
                  error={generation.alternativeError}
                  selectedModel={resolvedNoteModel}
                  reviewModel={reviewModel}
                  onRunAlternative={(kind, otherModel) => generation.generateAlternative(kind, otherModel)}
                  onApply={(section) => generation.applyAlternative(section, { onSaved: saving.clearSaved })}
                  onUndo={() => generation.undo({ onSaved: saving.clearSaved })}
                  canUndo={generation.revisionHistory.length > 0}
                  draftHistory={generation.draftHistory}
                  onRestore={(draft) => generation.restoreDraft(draft, { onSaved: saving.clearSaved })}
                  sources={generation.sourceBundle?.allSources || []}
                />
              )}
            </div>
          ) : (
            <>
              {!showSettings && (
                <div className="pb-2">
                  <h1 className="text-2xl font-semibold text-gray-900">New Meeting Note</h1>
                  <p className="mt-1 text-sm text-gray-500">Add a transcript, choose a folder, and generate a structured note for your Obsidian vault.</p>
                </div>
              )}

              <MeetingDetails
                meetingTitle={meetingTitle}
                setMeetingTitle={setMeetingTitle}
                meetingContext={meetingContext}
                setMeetingContext={setMeetingContext}
              />

              <DraftRestoreList entries={generation.draftHistory} onRestore={(draft) => generation.restoreDraft(draft, { onSaved: saving.clearSaved })} title="Recent Meeting Note Drafts" />

              <TranscriptInput
                transcript={transcript}
                setTranscript={setTranscript}
                extendedTranscript={extendedTranscript}
                setExtendedTranscript={setExtendedTranscript}
                slides={slides}
                setSlides={setSlides}
                settings={settings}
                model={model}
                onTitleSuggest={(suggested, options = {}) => {
                  if (options.replace || !meetingTitle) setMeetingTitle(suggested);
                }}
              />

              {transcript.trim() && !speakers.pending && (
                <div className="subpanel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900">Speaker Labels</p>
                    <p className="mt-0.5 text-sm text-gray-600">
                      {looksSpeakerLabeled(transcript)
                        ? "This transcript has speaker labels, so statements will be credited to the right person."
                        : "No speaker labels found. Claude can suggest likely speaker turns from the conversation. This is a best guess, not voice recognition."}
                    </p>
                    {speakers.error && <p role="alert" className="mt-1 text-sm text-red-700">{speakers.error} Try again, or generate without speaker labels.</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => speakers.detect(transcript)}
                    disabled={speakers.detecting}
                    className="btn-secondary whitespace-nowrap"
                  >
                    {speakers.detecting ? (
                      <>
                        <Spinner className="h-4 w-4" />
                        Finding Speakers…
                      </>
                    ) : looksSpeakerLabeled(transcript) ? "Detect Speakers Again" : "Detect Speakers"}
                  </button>
                </div>
              )}

              {speakers.pending && (
                <SpeakerReview
                  rawText={speakers.pending}
                  onConfirm={speakers.confirm}
                  onSkip={speakers.skip}
                />
              )}

              <FolderSelector
                vaultPath={settings.vaultPath}
                selectedFolder={selectedFolder}
                selectedLabel="Saving To"
                onSelect={(folder) => {
                  setSelectedFolder(folder);
                  setExistingNote(null);
                }}
                onSettingsClick={() => setShowSettings(true)}
              />

              <ExistingNoteSelector
                vaultPath={settings.vaultPath}
                folderPath={selectedFolder}
                meetingTitle={meetingTitle}
                updateMode={updateExisting}
                onUpdateModeChange={setUpdateExisting}
                selectedNote={existingNote}
                onSelect={(note) => {
                  setExistingNote(note);
                  if (note?.filename) setMeetingTitle(note.filename.replace(/\.md$/i, ""));
                }}
              />

              {sanitize.pendingReview && (
                <SanitizeReview
                  detected={sanitize.pendingReview}
                  savedReplacements={settings.replacements || []}
                  remembered={sanitize.remembered}
                  onConfirm={sanitize.confirm}
                  onSkip={sanitize.skip}
                />
              )}

              <RememberedPrivacyNote remembered={!sanitize.pendingReview && !sanitize.sanitizing ? sanitize.remembered : null} />

              {generation.processError && !busy && (
                <ErrorCard
                  message={generation.processError}
                  onRetry={handleProcess}
                  onSettings={() => { setShowSettings(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                />
              )}

              {!sanitize.pendingReview && processingPhase && (
                <ProcessingPanel
                  phase={processingPhase}
                  modelLabel={modelLabel}
                  folder={selectedFolder}
                  onCancel={generation.cancel}
                />
              )}

              {!sanitize.pendingReview && !processingPhase && (
                <section className="panel p-6 sm:p-8" aria-labelledby="step-generate">
                  <StepHeader n={4} id="step-generate" title="Generate Notes" description="Check the details, then generate. You review the note before anything is saved." />

                  <div className="space-y-4">
                    <div className="rounded-lg border border-hairline p-4">
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={includeFollowUp}
                          onChange={(event) => setIncludeFollowUp(event.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded accent-obsidian-600"
                        />
                        <span>
                          <span className="block text-sm font-medium text-gray-900">Also generate a follow-up email</span>
                          <span className="mt-0.5 block text-sm text-gray-500">
                            Written in the same request and saved on its own in Follow Up Emails.
                          </span>
                        </span>
                      </label>

                      {includeFollowUp && (
                        <div className="mt-4 grid gap-3 pl-7 sm:grid-cols-2">
                          <label className="text-sm font-medium text-gray-700">
                            Audience
                            <select
                              aria-label="Follow-up audience"
                              className="input mt-1.5"
                              value={followUpAudience}
                              onChange={(event) => setFollowUpAudience(event.target.value)}
                            >
                              <option value="customer">Customer</option>
                              <option value="internal">Internal Team</option>
                              <option value="mixed">Customer Plus NI Owners</option>
                            </select>
                          </label>
                          <label className="text-sm font-medium text-gray-700">
                            Tone
                            <select
                              aria-label="Follow-up tone"
                              className="input mt-1.5"
                              value={followUpTone}
                              onChange={(event) => setFollowUpTone(event.target.value)}
                            >
                              <option value="warm-professional">Warm and Professional</option>
                              <option value="concise-direct">Concise and Direct</option>
                              <option value="technical">Technical</option>
                              <option value="executive">Executive</option>
                            </select>
                          </label>
                        </div>
                      )}
                    </div>

                    <details className="group rounded-lg border border-hairline">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-gray-900">Model and Run Mode</span>
                          <span className="block truncate text-sm text-gray-500">{modelLabel}, {titleCase(runModeLabel(runMode))}</span>
                        </span>
                        <span className="flex items-center gap-1 text-sm text-gray-600">
                          <span className="group-open:hidden">Change</span>
                          <span className="hidden group-open:inline">Done</span>
                          <ChevronDownIcon className="h-4 w-4 transition-transform duration-150 group-open:rotate-180" />
                        </span>
                      </summary>
                      <div className="space-y-6 border-t border-hairline px-4 py-4">
                        <ModelPicker model={model} setModel={setModel} />
                        <RunModePicker value={runMode} onChange={setRunMode} estimatedCost={estimatedNoteCost} alternateEstimatedCost={estimatedAlternateNoteCost} model={resolvedNoteModel} reviewModel={reviewModel} onReviewModelChange={setReviewModelOverride} settings={settings} disabled={busy} />
                      </div>
                    </details>

                    <div className="rounded-lg bg-paper-surface p-4">
                      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
                        <dt className="text-gray-600">Saving To</dt>
                        <dd className="min-w-0">
                          <PathCrumbs path={selectedFolder} className="bg-white" />
                          {selectedFolder && settings.fiscalYearFolders !== false && (
                            <span className="mt-1 block text-xs text-gray-500">Filed in the fiscal-year subfolder that matches the date in the title</span>
                          )}
                        </dd>
                        <dt className="text-gray-600">File Name</dt>
                        <dd className="min-w-0 truncate font-mono text-xs leading-6 text-gray-800">
                          {meetingTitle ? `${meetingTitle}.md` : <span className="font-sans text-sm text-gray-500">Add a meeting title in step 1</span>}
                        </dd>
                      </dl>
                    </div>

                    {!transcript.trim() && (
                      <p className="text-sm text-gray-500">Add a transcript in step 2 to generate notes.</p>
                    )}
                    {transcript.trim() && updateExisting && !existingNote && (
                      <p className="text-sm text-gray-500">Choose the note to update, or switch back to New Note.</p>
                    )}

                    <button
                      type="button"
                      onClick={handleProcess}
                      disabled={!canProcess}
                      className="btn-primary h-11 w-full text-base"
                    >
                      Generate Meeting Notes
                      <ArrowRightIcon className="h-4 w-4" />
                    </button>

                    <div className="flex min-h-6 items-center justify-center text-sm" aria-live="polite">
                      {saving.transcriptSaved ? (
                        <span className="flex min-w-0 items-center gap-1.5 text-gray-600">
                          <CheckIcon className="h-4 w-4 text-obsidian-600" />
                          Transcript saved to <span className="truncate font-mono text-xs text-gray-800">{saving.transcriptSavedPath}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSaveTranscriptButton}
                          disabled={saving.savingTranscript || sanitize.sanitizing || !transcript.trim() || !settings.vaultPath}
                          className="btn-ghost text-sm"
                        >
                          {saving.savingTranscript
                            ? "Saving Transcript…"
                            : sanitize.sanitizing && sanitize.pendingAction === "saveTranscript"
                              ? "Checking for Names…"
                              : "Save Transcript Only"}
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              )}
            </>
          )
        )}
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto max-w-[760px] px-4 py-4 text-center text-xs text-gray-500 sm:px-6">
          <span translate="no">Obsidian Meeting Notes</span> · Version {process.env.NEXT_PUBLIC_BUILD_DATE || "development"}
        </div>
      </footer>
    </div>
  );
}
