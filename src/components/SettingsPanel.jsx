"use client";

import { useState, useRef } from "react";
import { DEFAULT_ACCOUNTS } from "@/lib/accounts";
import { apiFetch, approveLocalPaths } from "@/lib/apiClient";
import { parseTodoistProjectId } from "@/lib/todoist";
import { goalsToText, parseGoalsText } from "@/lib/goals";
import { EXAMPLE_TRANSCRIPTS_PATH, EXAMPLE_VAULT_PATH } from "@/lib/hostPlatform";
import ModelPicker from "@/components/ModelPicker";
import { AUTO_MODEL } from "@/lib/models";
import { IGNORE, normalizePrivacyDecisions, removePrivacyDecision } from "@/lib/privacyDecisions";

const CONFIG_VERSION = 1;

// Turn a persisted account (array fields) back into a form row (text fields).
function accountToFormRow(a) {
  return {
    name: a.name || "",
    archiveFolder: a.archiveFolder || "",
    todoistLabel: a.todoistLabel || "",
    emailDomainsText: (a.emailDomains || []).join(", "),
    aliasesText: (a.aliases || []).join(", "),
    keywordsText: (a.keywords || []).join(", "),
    agreements: (a.agreements || []).map((g) => ({
      type: g.type === "EP" ? "EP" : "EA",
      number: g.number || "",
      keywordsText: (g.keywords || []).join(", "),
    })),
  };
}

export default function SettingsPanel({ settings, onSave, onClose }) {
  const [form, setForm] = useState({
    vaultPath: settings.vaultPath || "",
    transcriptsPath: settings.transcriptsPath || "",
    apiKey: settings.apiKey || "",
    openaiApiKey: settings.openaiApiKey || "",
    todoistApiToken: settings.todoistApiToken || "",
    todoistProject: settings.todoistProject || "",
    aiPrivacyScan: settings.aiPrivacyScan !== false,
    fiscalYearFolders: settings.fiscalYearFolders !== false,
    ownerNamesText: (settings.ownerNames || []).join(", "),
    ownerPronouns: settings.ownerPronouns || "",
    // Goals are edited as pasted text and parsed on save, so a review
    // document can be dropped in whole.
    goalsText: goalsToText(settings.goals || []),
    model: settings.model || AUTO_MODEL,
    replacements: settings.replacements || [],
    privacyDecisions: normalizePrivacyDecisions(settings.privacyDecisions),
    corrections: settings.corrections || [],
    // Edit aliases/keywords as comma-separated strings; split on save.
    accounts: (settings.accounts?.length ? settings.accounts : DEFAULT_ACCOUNTS).map(accountToFormRow),
  });
  const [newFind, setNewFind] = useState("");
  const [newReplace, setNewReplace] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [newOriginal, setNewOriginal] = useState("");
  const [newAlias, setNewAlias] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [suggestions, setSuggestions] = useState(null); // { account: [{term,count}] }
  const [suggestError, setSuggestError] = useState(null);
  const [pickedTerms, setPickedTerms] = useState(new Set()); // "account||term"
  const [includeKeyInExport, setIncludeKeyInExport] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState(null); // { ok, message }
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupPreview, setCleanupPreview] = useState(null); // route preview response
  const [cleanupResult, setCleanupResult] = useState(null); // { ok, message }
  const [organizeBusy, setOrganizeBusy] = useState(false);
  const [organizePreview, setOrganizePreview] = useState(null);
  const [organizeResult, setOrganizeResult] = useState(null); // { ok, message }
  const [organizeRollups, setOrganizeRollups] = useState(false);
  const [canUndoOrganize, setCanUndoOrganize] = useState(false);
  const [importMsg, setImportMsg] = useState(null); // { ok, message }
  const importInputRef = useRef(null);
  const goalsFileRef = useRef(null);

  async function handleTodoistBackfill() {
    setBackfilling(true);
    setBackfillResult(null);
    try {
      await approveLocalPaths({ vaultPath: form.vaultPath.trim() });
      const res = await apiFetch("/api/todoist-backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vaultPath: form.vaultPath.trim(),
          apiToken: form.todoistApiToken.trim(),
          projectId: parseTodoistProjectId(form.todoistProject),
          ownerNames: form.ownerNamesText.split(",").map((n) => n.trim()).filter(Boolean),
          accounts: formAccounts(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Backfill failed");
      const parts = [
        `${data.created} task${data.created !== 1 ? "s" : ""} added`,
        data.droppedDues ? `${data.droppedDues} dated by their note's date (original due wasn't parseable)` : null,
        data.duplicates ? `${data.duplicates} already in Todoist` : null,
        data.failed?.length ? `${data.failed.length} failed` : null,
        data.capped ? "capped at 100 per run — run again for the rest" : null,
      ].filter(Boolean).join(", ");
      const failDetails = [...new Set((data.failed || []).map((f) => f.error))].slice(0, 3).join(" · ");
      setBackfillResult({
        ok: !data.failed?.length,
        message: `${parts} (from ${data.scannedNotes} notes in the last month).${failDetails ? ` Errors: ${failDetails}` : ""}`,
      });
    } catch (err) {
      setBackfillResult({ ok: false, message: err.message });
    } finally {
      setBackfilling(false);
    }
  }

  async function handleOrganizePreview(includeRollups = organizeRollups) {
    setOrganizeBusy(true);
    setOrganizePreview(null);
    setOrganizeResult(null);
    try {
      await approveLocalPaths({ vaultPath: form.vaultPath.trim() });
      const res = await apiFetch("/api/organize-fy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", vaultPath: form.vaultPath.trim(), includeRollups }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview failed");
      setOrganizePreview(data);
      setCanUndoOrganize(!!data.canUndo);
    } catch (err) {
      setOrganizeResult({ ok: false, message: err.message });
    } finally {
      setOrganizeBusy(false);
    }
  }

  async function handleOrganizeApply() {
    if (!organizePreview?.moves?.length) return;
    setOrganizeBusy(true);
    setOrganizeResult(null);
    try {
      const res = await apiFetch("/api/organize-fy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "apply", vaultPath: form.vaultPath.trim(), moves: organizePreview.moves }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Organize failed");
      setOrganizePreview(null);
      setCanUndoOrganize(!!data.canUndo);
      setOrganizeResult({
        ok: true,
        message: `${data.moved} note${data.moved !== 1 ? "s" : ""} filed into fiscal-year folders${data.skipped ? ` (${data.skipped} skipped — changed since preview)` : ""}.`,
      });
    } catch (err) {
      setOrganizeResult({ ok: false, message: err.message });
    } finally {
      setOrganizeBusy(false);
    }
  }

  async function handleOrganizeUndo() {
    setOrganizeBusy(true);
    setOrganizeResult(null);
    try {
      const res = await apiFetch("/api/organize-fy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "undo", vaultPath: form.vaultPath.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Undo failed");
      setCanUndoOrganize(!!data.canUndo);
      setOrganizeResult({
        ok: true,
        message: `${data.restored} note${data.restored !== 1 ? "s" : ""} put back${data.skipped ? ` (${data.skipped} left alone — moved or renamed since)` : ""}.`,
      });
    } catch (err) {
      setOrganizeResult({ ok: false, message: err.message });
    } finally {
      setOrganizeBusy(false);
    }
  }

  async function handleCleanupPreview() {
    setCleanupBusy(true);
    setCleanupPreview(null);
    setCleanupResult(null);
    try {
      await approveLocalPaths({ vaultPath: form.vaultPath.trim() });
      const res = await apiFetch("/api/cleanup-action-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vaultPath: form.vaultPath.trim(),
          mode: "preview",
          ownerNames: form.ownerNamesText.split(",").map((n) => n.trim()).filter(Boolean),
          apiKey: form.apiKey.trim() || undefined,
          openaiApiKey: form.openaiApiKey.trim() || undefined,
          model: form.model,
          todoistToken: form.todoistApiToken.trim() || undefined,
          todoistProjectId: parseTodoistProjectId(form.todoistProject) || undefined,
          replacements: form.replacements || [],
          corrections: form.corrections || [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cleanup preview failed");
      setCleanupPreview(data);
    } catch (err) {
      setCleanupResult({ ok: false, message: err.message });
    } finally {
      setCleanupBusy(false);
    }
  }

  async function handleCleanupApply() {
    if (!cleanupPreview?.files?.length) return;
    setCleanupBusy(true);
    setCleanupResult(null);
    try {
      const res = await apiFetch("/api/cleanup-action-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vaultPath: form.vaultPath.trim(),
          mode: "apply",
          files: cleanupPreview.files,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cleanup apply failed");
      setCleanupPreview(null);
      setCleanupResult({
        ok: true,
        message: `${data.editsApplied} edit${data.editsApplied !== 1 ? "s" : ""} applied across ${data.updatedFiles.length} note${data.updatedFiles.length !== 1 ? "s" : ""}${data.editsSkipped ? ` (${data.editsSkipped} skipped — files changed since preview)` : ""}. Originals backed up under .notetaker/backups.`,
      });
    } catch (err) {
      setCleanupResult({ ok: false, message: err.message });
    } finally {
      setCleanupBusy(false);
    }
  }

  function formAccounts() {
    return form.accounts
      .filter((a) => a.name.trim())
      .map((a) => ({
        name: a.name.trim(),
        archiveFolder: a.archiveFolder.trim(),
        todoistLabel: (a.todoistLabel || "").trim(),
        emailDomains: (a.emailDomainsText || "").split(",").map((s) => s.trim()).filter(Boolean),
        aliases: a.aliasesText.split(",").map((s) => s.trim()).filter(Boolean),
        keywords: a.keywordsText.split(",").map((s) => s.trim()).filter(Boolean),
      }));
  }

  async function handleSuggestKeywords() {
    if (!form.vaultPath.trim()) return;
    setSuggesting(true);
    setSuggestError(null);
    setSuggestions(null);
    setPickedTerms(new Set());
    try {
      const params = new URLSearchParams({
        vaultPath: form.vaultPath.trim(),
        accounts: JSON.stringify(formAccounts()),
      });
      if (form.transcriptsPath.trim()) params.set("transcriptsPath", form.transcriptsPath.trim());
      const res = await apiFetch(`/api/suggest-keywords?${params}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Scan failed");
      setSuggestions(data.suggestions || {});
    } catch (e) {
      setSuggestError(e.message);
    } finally {
      setSuggesting(false);
    }
  }

  function togglePicked(account, term) {
    setPickedTerms((prev) => {
      const key = `${account}||${term}`;
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function addPickedKeywords() {
    setForm((f) => ({
      ...f,
      accounts: f.accounts.map((a) => {
        const terms = [...pickedTerms]
          .map((k) => k.split("||"))
          .filter(([acct]) => acct === a.name.trim())
          .map(([, term]) => term);
        if (!terms.length) return a;
        const existing = a.keywordsText.split(",").map((s) => s.trim()).filter(Boolean);
        const merged = [...existing, ...terms.filter((t) => !existing.some((e) => e.toLowerCase() === t.toLowerCase()))];
        return { ...a, keywordsText: merged.join(", ") };
      }),
    }));
    setPickedTerms(new Set());
    setSuggestions(null);
  }

  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setTestResult(null);
  }

  async function handleTestVault() {
    if (!form.vaultPath.trim()) return;
    setTesting(true);
    setTestResult(null);
    try {
      await approveLocalPaths({
        vaultPath: form.vaultPath.trim(),
        transcriptsPath: form.transcriptsPath.trim(),
      });
      const res = await apiFetch(`/api/folders?vaultPath=${encodeURIComponent(form.vaultPath.trim())}`);
      const data = await res.json();
      if (res.ok) {
        setTestResult({ ok: true, message: `Found ${data.folders.length} folders in vault.` });
      } else {
        setTestResult({ ok: false, message: data.error });
      }
    } catch {
      setTestResult({ ok: false, message: "Could not connect to server." });
    } finally {
      setTesting(false);
    }
  }

  function addReplacement() {
    const orig = newOriginal.trim();
    const alias = newAlias.trim();
    if (!orig || !alias) return;
    if (form.replacements.some((r) => r.original.toLowerCase() === orig.toLowerCase())) return;
    setForm((f) => ({ ...f, replacements: [...f.replacements, { original: orig, alias }] }));
    setNewOriginal("");
    setNewAlias("");
  }

  function removeReplacement(i) {
    setForm((f) => ({ ...f, replacements: f.replacements.filter((_, idx) => idx !== i) }));
  }

  // Forgetting a choice puts the term back on the Privacy Review card the
  // next time it is detected.
  function forgetDecision(text) {
    setForm((f) => ({ ...f, privacyDecisions: removePrivacyDecision(f.privacyDecisions, text) }));
  }

  function forgetDecisions(decision) {
    setForm((f) => ({ ...f, privacyDecisions: f.privacyDecisions.filter((item) => item.decision !== decision) }));
  }

  function addCorrection() {
    const find = newFind.trim();
    if (!find) return;
    setForm((f) => ({ ...f, corrections: [...f.corrections, { find, replace: newReplace }] }));
    setNewFind("");
    setNewReplace("");
  }

  function removeCorrection(i) {
    setForm((f) => ({ ...f, corrections: f.corrections.filter((_, idx) => idx !== i) }));
  }

  function updateAccount(i, field, value) {
    setForm((f) => ({
      ...f,
      accounts: f.accounts.map((a, idx) => (idx === i ? { ...a, [field]: value } : a)),
    }));
  }

  function addAccount() {
    setForm((f) => ({ ...f, accounts: [...f.accounts, { name: "", archiveFolder: "", todoistLabel: "", emailDomainsText: "", aliasesText: "", keywordsText: "", agreements: [] }] }));
  }

  function removeAccount(i) {
    setForm((f) => ({ ...f, accounts: f.accounts.filter((_, idx) => idx !== i) }));
  }

  function addAgreement(accountIdx) {
    setForm((f) => ({
      ...f,
      accounts: f.accounts.map((a, idx) =>
        idx === accountIdx ? { ...a, agreements: [...(a.agreements || []), { type: "EA", number: "", keywordsText: "" }] } : a
      ),
    }));
  }

  function updateAgreement(accountIdx, agrIdx, field, value) {
    setForm((f) => ({
      ...f,
      accounts: f.accounts.map((a, idx) =>
        idx === accountIdx
          ? { ...a, agreements: a.agreements.map((g, gi) => (gi === agrIdx ? { ...g, [field]: value } : g)) }
          : a
      ),
    }));
  }

  function removeAgreement(accountIdx, agrIdx) {
    setForm((f) => ({
      ...f,
      accounts: f.accounts.map((a, idx) =>
        idx === accountIdx ? { ...a, agreements: a.agreements.filter((_, gi) => gi !== agrIdx) } : a
      ),
    }));
  }

  // Convert the form's account rows (with comma-separated text fields) back
  // into the canonical persisted account shape.
  function serializeAccounts() {
    return form.accounts
      .filter((a) => a.name.trim())
      .map((a) => ({
        name: a.name.trim(),
        archiveFolder: a.archiveFolder.trim(),
        todoistLabel: (a.todoistLabel || "").trim(),
        emailDomains: (a.emailDomainsText || "").split(",").map((s) => s.trim()).filter(Boolean),
        aliases: a.aliasesText.split(",").map((s) => s.trim()).filter(Boolean),
        keywords: a.keywordsText.split(",").map((s) => s.trim()).filter(Boolean),
        agreements: (a.agreements || [])
          .filter((g) => g.number.trim())
          .map((g) => ({
            type: g.type === "EP" ? "EP" : "EA",
            number: g.number.trim(),
            keywords: g.keywordsText.split(",").map((s) => s.trim()).filter(Boolean),
          })),
      }));
  }

  function handleSave() {
    onSave({
      vaultPath: form.vaultPath.trim(),
      transcriptsPath: form.transcriptsPath.trim(),
      apiKey: form.apiKey.trim(),
      openaiApiKey: form.openaiApiKey.trim(),
      todoistApiToken: form.todoistApiToken.trim(),
      todoistProject: form.todoistProject.trim(),
      aiPrivacyScan: form.aiPrivacyScan,
      fiscalYearFolders: form.fiscalYearFolders,
      model: form.model,
      replacements: form.replacements,
      privacyDecisions: form.privacyDecisions,
      corrections: form.corrections,
      ownerNames: form.ownerNamesText.split(",").map((n) => n.trim()).filter(Boolean),
      ownerPronouns: form.ownerPronouns.trim(),
      accounts: serializeAccounts(),
      goals: parseGoalsText(form.goalsText),
    });
  }

  // Download the current (in-form, unsaved-edits-included) config as JSON.
  // API key is excluded unless the user opts in — it's a credential and the
  // glossary already contains real names, so the file is sensitive either way.
  function handleExport() {
    const config = {
      _type: "notetaker-settings",
      version: CONFIG_VERSION,
      exportedAt: new Date().toISOString(),
      vaultPath: form.vaultPath.trim(),
      transcriptsPath: form.transcriptsPath.trim(),
      model: form.model,
      replacements: form.replacements,
      privacyDecisions: form.privacyDecisions,
      corrections: form.corrections,
      accounts: serializeAccounts(),
      goals: parseGoalsText(form.goalsText),
      todoistProject: form.todoistProject.trim(),
      ...(includeKeyInExport && form.openaiApiKey.trim() ? { openaiApiKey: form.openaiApiKey.trim() } : {}),
      ...(includeKeyInExport && form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
      ...(includeKeyInExport && form.todoistApiToken.trim() ? { todoistApiToken: form.todoistApiToken.trim() } : {}),
    };
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `notetaker-settings-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handleImportFile(file) {
    if (!file) return;
    setImportMsg(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const cfg = JSON.parse(e.target.result);
        if (cfg._type && cfg._type !== "notetaker-settings") {
          throw new Error("This file isn't a Notetaker settings export.");
        }
        setForm((f) => ({
          ...f,
          vaultPath: typeof cfg.vaultPath === "string" ? cfg.vaultPath : f.vaultPath,
          transcriptsPath: typeof cfg.transcriptsPath === "string" ? cfg.transcriptsPath : f.transcriptsPath,
          model: cfg.model || f.model,
          openaiApiKey: typeof cfg.openaiApiKey === "string" && cfg.openaiApiKey ? cfg.openaiApiKey : f.openaiApiKey,
          apiKey: typeof cfg.apiKey === "string" && cfg.apiKey ? cfg.apiKey : f.apiKey,
          todoistApiToken: typeof cfg.todoistApiToken === "string" && cfg.todoistApiToken ? cfg.todoistApiToken : f.todoistApiToken,
          todoistProject: typeof cfg.todoistProject === "string" && cfg.todoistProject ? cfg.todoistProject : f.todoistProject,
          replacements: Array.isArray(cfg.replacements) ? cfg.replacements : f.replacements,
          privacyDecisions: Array.isArray(cfg.privacyDecisions) ? normalizePrivacyDecisions(cfg.privacyDecisions) : f.privacyDecisions,
          corrections: Array.isArray(cfg.corrections) ? cfg.corrections : f.corrections,
          ownerNamesText: Array.isArray(cfg.ownerNames) ? cfg.ownerNames.join(", ") : f.ownerNamesText,
          ownerPronouns: typeof cfg.ownerPronouns === "string" ? cfg.ownerPronouns : f.ownerPronouns,
          goalsText: Array.isArray(cfg.goals) ? goalsToText(cfg.goals) : f.goalsText,
          accounts: Array.isArray(cfg.accounts) && cfg.accounts.length
            ? cfg.accounts.map(accountToFormRow)
            : f.accounts,
        }));
        const counts = [
          Array.isArray(cfg.accounts) ? `${cfg.accounts.length} accounts` : null,
          Array.isArray(cfg.replacements) ? `${cfg.replacements.length} replacements` : null,
          Array.isArray(cfg.privacyDecisions) ? `${normalizePrivacyDecisions(cfg.privacyDecisions).length} remembered privacy choices` : null,
          Array.isArray(cfg.corrections) ? `${cfg.corrections.length} corrections` : null,
        ].filter(Boolean).join(", ");
        setImportMsg({ ok: true, message: `Loaded ${counts || "config"}. Review, then click Save Settings to apply.` });
        setTestResult(null);
      } catch (err) {
        setImportMsg({ ok: false, message: `Could not import: ${err.message}` });
      }
    };
    reader.onerror = () => setImportMsg({ ok: false, message: "Could not read the file." });
    reader.readAsText(file);
  }

  return (
    <div className="card p-6 mb-6">
      <div className="flex items-center justify-between mb-5">
        <h2 className="section-header mb-0">Settings</h2>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="space-y-5">
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm font-medium text-gray-800">Backup &amp; transfer</p>
              <p className="text-xs text-gray-500">Export all settings (accounts, keywords, EA/EP numbers, glossary, corrections) to a file, or import one on another machine.</p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button onClick={handleExport} className="btn-secondary text-xs whitespace-nowrap">Export config</button>
              <button onClick={() => importInputRef.current?.click()} className="btn-secondary text-xs whitespace-nowrap">Import config</button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => { handleImportFile(e.target.files[0]); e.target.value = ""; }}
              />
            </div>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-gray-500 mt-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeKeyInExport}
              onChange={(e) => setIncludeKeyInExport(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-obsidian-600"
            />
            Include API key in export (the file also contains real names from your glossary — keep it private)
          </label>
          {importMsg && (
            <p className={`text-xs mt-2 ${importMsg.ok ? "text-green-600" : "text-red-600"}`}>
              {importMsg.ok ? "✓ " : "✗ "}{importMsg.message}
            </p>
          )}
        </div>

        <div>
          <label className="label">Obsidian Vault Path</label>
          <p className="text-xs text-gray-500 mb-2">
            The full path to your Obsidian vault folder on your machine. Example:{" "}
            <code className="bg-gray-100 px-1 rounded">{EXAMPLE_VAULT_PATH}</code>
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              className="input flex-1"
              aria-label="Obsidian vault path"
              placeholder={EXAMPLE_VAULT_PATH}
              value={form.vaultPath}
              onChange={(e) => handleChange("vaultPath", e.target.value)}
            />
            <button
              className="btn-secondary whitespace-nowrap"
              onClick={handleTestVault}
              disabled={testing || !form.vaultPath.trim()}
            >
              {testing ? "Testing..." : "Test Path"}
            </button>
          </div>
          {testResult && (
            <p className={`mt-2 text-sm ${testResult.ok ? "text-green-600" : "text-red-600"}`}>
              {testResult.ok ? "✓ " : "✗ "}
              {testResult.message}
            </p>
          )}
        </div>

        <div>
          <label className="label">Transcripts Archive Path</label>
          <p className="text-xs text-gray-500 mb-2">
            Folder where raw transcripts are saved after each generation. Change this to move where transcripts go. Subfolders are created automatically per account using each account's “Archive folder” name below (unmatched meetings go to Internal Transcripts). This folder also holds the portable config/glossary files.
          </p>
          <input
            type="text"
            className="input"
            aria-label="Transcripts archive path"
            placeholder={EXAMPLE_TRANSCRIPTS_PATH}
            value={form.transcriptsPath}
            onChange={(e) => handleChange("transcriptsPath", e.target.value)}
          />
        </div>

        <div>
          <label className="label">Anthropic API Key</label>
          <p className="text-xs text-gray-500 mb-2">
            Your API key from{" "}
            <span className="font-medium">console.anthropic.com</span>. Stored locally in this browser.
            Alternatively, set <code className="bg-gray-100 px-1 rounded">ANTHROPIC_API_KEY</code> in{" "}
            <code className="bg-gray-100 px-1 rounded">.env.local</code>.
          </p>
          <input
            type="password"
            className="input"
            placeholder="sk-ant-..."
            value={form.apiKey}
            onChange={(e) => handleChange("apiKey", e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="openai-api-key" className="label">OpenAI API Key (ChatGPT)</label>
          <p className="text-xs text-gray-500 mb-2">For ChatGPT note generation and EA activity reports. Add an OpenAI API key, or set <code>OPENAI_API_KEY</code> in <code>.env.local</code>. Uses separately billed OpenAI API access. Stored locally in this browser.</p>
          <input id="openai-api-key" type="password" className="input" placeholder="sk-..." autoComplete="off" value={form.openaiApiKey} onChange={(e) => handleChange("openaiApiKey", e.target.value)} />
        </div>

        <div>
          <label className="label">Todoist <span className="font-normal text-gray-400">(optional)</span></label>
          <p className="text-xs text-gray-500 mb-2">
            When both fields are set, your own action items (owner matches your names, CS, or CSM) are added to this
            Todoist project after a meeting note saves, and each email note adds a &quot;respond in 2 days&quot; reminder.
            Tasks are labeled with the account folder. Token: Todoist Settings → Integrations → Developer.
          </p>
          <div className="space-y-2">
            <input
              type="password"
              className="input"
              placeholder="Todoist API token"
              value={form.todoistApiToken}
              onChange={(e) => handleChange("todoistApiToken", e.target.value)}
            />
            <input
              type="text"
              className="input"
              placeholder="Project URL or ID, e.g. https://app.todoist.com/app/project/work-tasks-..."
              value={form.todoistProject}
              onChange={(e) => handleChange("todoistProject", e.target.value)}
            />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTodoistBackfill}
                disabled={backfilling || !form.vaultPath.trim() || !form.todoistApiToken.trim() || !parseTodoistProjectId(form.todoistProject)}
                className="btn-secondary text-xs"
              >
                {backfilling ? "Scanning vault..." : "Push last month's to-dos"}
              </button>
              <span className="text-xs text-gray-500">
                Scans every folder for notes from the last month and adds your open action items (your names, CS, or CSM). Items already in the project are skipped, so it&apos;s safe to re-run.
              </span>
            </div>
            {backfillResult && (
              <p className={`text-xs ${backfillResult.ok ? "text-green-700" : "text-red-600"}`}>{backfillResult.message}</p>
            )}
          </div>
        </div>

        <div>
          <label className="label">Fiscal-Year Folders</label>
          <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded accent-obsidian-600"
              checked={form.fiscalYearFolders}
              onChange={(e) => handleChange("fiscalYearFolders", e.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium text-gray-800">File notes by fiscal year (Oct&nbsp;1 – Sep&nbsp;30)</span>
              <span className="block text-xs text-gray-500 mt-0.5">
                A note saved into an account folder goes into an <code className="font-mono">FY2026</code> subfolder chosen by
                the date in its title — October 2025 through September 2026 is FY2026. A note with no date in its title stays
                in the account folder. This only changes where notes are written: reports, mapping, keyword search and
                everything else still read the whole account across every year.
              </span>
            </span>
          </label>

          <p className="text-xs text-gray-500 mt-3 mb-2">
            Already have notes sitting in your account folders? This files them by the date in each name. Undated notes are
            left where they are. Nothing moves until you apply, and the whole run can be undone.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => handleOrganizePreview()}
              disabled={organizeBusy || !form.vaultPath.trim()}
              className="btn-secondary text-xs"
            >
              {organizeBusy && !organizePreview ? "Scanning vault..." : "Preview filing"}
            </button>
            {canUndoOrganize && (
              <button type="button" onClick={handleOrganizeUndo} disabled={organizeBusy} className="btn-secondary text-xs">
                Undo last filing
              </button>
            )}
          </div>

          {organizePreview && (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-gray-600">
                {organizePreview.scanned} notes scanned — {organizePreview.moves.length} to file,{" "}
                {organizePreview.alreadyFiled} already filed, {organizePreview.skippedCount} left in place (no date in the name).
              </p>
              {organizePreview.accounts.length ? (
                <>
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100 text-xs">
                    {organizePreview.accounts.map((account) => (
                      <div key={account.account} className="p-2">
                        <p className="font-medium text-gray-700 truncate">
                          {account.account} <span className="text-gray-400">— {account.total} note{account.total !== 1 ? "s" : ""}</span>
                        </p>
                        <p className="mt-1 text-gray-500">
                          {account.years.map((year) => `${year.fiscalYear}: ${year.count}`).join(" · ")}
                        </p>
                      </div>
                    ))}
                  </div>
                  <label className="flex items-start gap-2 text-xs text-gray-600">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={organizeRollups}
                      onChange={(e) => {
                        setOrganizeRollups(e.target.checked);
                        handleOrganizePreview(e.target.checked);
                      }}
                    />
                    <span>
                      Also move the undated rollups (Customer Facts &amp; Callouts, Customer Site Mapping) into the open
                      fiscal year — otherwise they stay at the account root and a new copy appears the next time one is rebuilt.
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={handleOrganizeApply}
                    disabled={organizeBusy}
                    className="btn-primary text-xs"
                  >
                    {organizeBusy ? "Filing..." : `File ${organizePreview.moves.length} note${organizePreview.moves.length !== 1 ? "s" : ""}`}
                  </button>
                  <p className="text-xs text-gray-500">
                    Obsidian resolves <code className="font-mono">[[links]]</code> by note name, so links between these notes
                    keep working after the move.
                  </p>
                </>
              ) : (
                <p className="text-xs text-green-700">Nothing to file — every dated note is already in a fiscal-year folder.</p>
              )}
            </div>
          )}
          {organizeResult && (
            <p className={`mt-2 text-xs ${organizeResult.ok ? "text-green-700" : "text-red-600"}`}>{organizeResult.message}</p>
          )}
        </div>

        <div>
          <label className="label">Action Item Cleanup</label>
          <p className="text-xs text-gray-500 mb-2">
            Scans notes from the past 2 months: removes leftover source markers like [T1] [N2], normalizes action-item
            lines (owners like &quot;me&quot; become your name, duplicates are removed), checks off items you completed in
            Todoist, and — with your API key — items that later notes show were done. Nothing is written until you apply, and every changed note is backed up first.
          </p>
          <button
            type="button"
            onClick={handleCleanupPreview}
            disabled={cleanupBusy || !form.vaultPath.trim()}
            className="btn-secondary text-xs"
          >
            {cleanupBusy && !cleanupPreview ? "Scanning notes..." : "Preview cleanup"}
          </button>
          {cleanupPreview && (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-gray-600">
                {cleanupPreview.scannedNotes} notes scanned — {cleanupPreview.counts.citations || 0} source marker{cleanupPreview.counts.citations !== 1 ? "s" : ""} to remove,{" "}
                {cleanupPreview.counts.mechanical} formatting fix{cleanupPreview.counts.mechanical !== 1 ? "es" : ""},{" "}
                {cleanupPreview.counts.todoistCompleted} done in Todoist, {cleanupPreview.counts.aiCompleted} done per later notes.
              </p>
              {cleanupPreview.warnings?.map((w, i) => (
                <p key={i} className="text-xs text-amber-700">{w}</p>
              ))}
              {cleanupPreview.files.length ? (
                <>
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100 text-xs">
                    {cleanupPreview.files.map((file) => (
                      <div key={file.relativePath} className="p-2">
                        <p className="font-medium text-gray-700 truncate">{file.relativePath}</p>
                        {file.edits.map((edit, i) => (
                          <p key={i} className="mt-1 text-gray-500 truncate">
                            {edit.to === "" ? "− " : "• "}{(edit.to || edit.from).trim().slice(0, 110)} <span className="text-gray-400">({edit.reason})</span>
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleCleanupApply}
                    disabled={cleanupBusy}
                    className="btn-primary text-xs"
                  >
                    {cleanupBusy ? "Applying..." : `Apply ${cleanupPreview.files.reduce((n, f) => n + f.edits.length, 0)} edits`}
                  </button>
                </>
              ) : (
                <p className="text-xs text-green-700">Nothing to clean up — action items look good.</p>
              )}
            </div>
          )}
          {cleanupResult && (
            <p className={`mt-2 text-xs ${cleanupResult.ok ? "text-green-700" : "text-red-600"}`}>{cleanupResult.message}</p>
          )}
        </div>

        <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded accent-obsidian-600"
            checked={form.aiPrivacyScan}
            onChange={(e) => handleChange("aiPrivacyScan", e.target.checked)}
          />
          <span>
            <span className="block text-sm font-medium text-gray-800">Use AI as an extra privacy-detection pass</span>
            <span className="block text-xs text-gray-500 mt-0.5">
              Local detection always checks emails, phones, IDs, secrets, addresses, URLs, speaker names, organizations, and capitalized names anywhere in a sentence first. It does not judge all-capitals acronyms or a lone surname that is also an everyday word (Stone, Baker), so add a sensitive one as an account alias or Privacy Replacement. This optional second pass can find more names, but any leftovers may be sent to the selected AI during detection.
            </span>
          </span>
        </label>

        <div>
          <label className="label">Your names (for action-item matching)</label>
          <p className="text-xs text-gray-500 mb-2">
            Comma-separated. Action items and next steps naming you — or a Customer Success / CSM role — are collected into the weekly ToDos file. Leave blank to match on role terms only.
          </p>
          <input
            type="text"
            className="input"
            placeholder="e.g. Jordan, Jordy"
            value={form.ownerNamesText}
            onChange={(e) => handleChange("ownerNamesText", e.target.value)}
          />
        </div>

        <div>
          <label className="label">Your pronouns <span className="font-normal text-gray-400">(optional)</span></label>
          <p className="text-xs text-gray-500 mb-2">
            Used when a note refers to you. A transcript rarely states this, so without it a note can guess wrong and the mistake then travels into everything built from that note.
          </p>
          <input
            type="text"
            className="input"
            placeholder="e.g. she/her"
            value={form.ownerPronouns}
            onChange={(e) => handleChange("ownerPronouns", e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="goals-text" className="label">Performance Goals <span className="font-normal text-gray-400">(optional)</span></label>
          <p className="text-xs text-gray-500 mb-2">
            Paste your review goals — one per line, as <code className="bg-gray-100 px-1 rounded">Goal — target</code> or{" "}
            <code className="bg-gray-100 px-1 rounded">Goal: target</code>. Bullets, numbering, and a pasted Markdown table all work.
            New notes then record what actually contributed to a goal, and the Goals tab rolls those up for your review.
          </p>
          <textarea
            id="goals-text"
            className="input font-mono text-xs"
            rows={5}
            value={form.goalsText}
            onChange={(e) => handleChange("goalsText", e.target.value)}
            placeholder={"Training credit utilization — 15% by year end\nCase studies — 4 completed\nAccount growth — 7% above baseline"}
          />
          <div className="mt-2 flex items-center gap-3">
            <button type="button" className="btn-secondary text-xs" onClick={() => goalsFileRef.current?.click()}>Upload goals file</button>
            <span className="text-xs text-gray-500">
              {parseGoalsText(form.goalsText).length} goal{parseGoalsText(form.goalsText).length !== 1 ? "s" : ""} detected
            </span>
            <input
              ref={goalsFileRef}
              type="file"
              accept=".txt,.md,.csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const text = await file.text();
                // Append rather than replace, so uploading a second document
                // never quietly discards goals already entered.
                handleChange("goalsText", [form.goalsText.trim(), text.trim()].filter(Boolean).join("\n"));
              }}
            />
          </div>
        </div>

        <div>
          <label className="label">Default Model</label>
          <p className="text-xs text-gray-500 mb-2">
            Claude and ChatGPT both offer the same three tiers, and either can write your notes — pick whichever you prefer. Each option shows its input and output price per million tokens, and you can change models for every note or report.
          </p>
          <ModelPicker model={form.model} setModel={(id) => handleChange("model", id)} />
        </div>

        <div>
          <label className="label">Privacy Replacements</label>
          <p className="text-xs text-gray-500 mb-3">
            These terms are always anonymized before sending transcripts to Claude. You can also add terms during the per-transcript review.
          </p>

          {form.replacements.length > 0 && (
            <div className="mb-3 space-y-1.5">
              {form.replacements.map((r, i) => (
                <div key={i} className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200 text-sm">
                  <span className="font-medium text-gray-800 flex-1">{r.original}</span>
                  <span className="text-gray-400">→</span>
                  <span className="font-mono text-xs text-obsidian-700 bg-obsidian-50 px-1.5 py-0.5 rounded">{r.alias}</span>
                  <button
                    onClick={() => removeReplacement(i)}
                    className="text-gray-400 hover:text-red-500 ml-1"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              className="input flex-1"
              placeholder="Original (e.g. Acme)"
              value={newOriginal}
              onChange={(e) => setNewOriginal(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addReplacement()}
            />
            <input
              type="text"
              className="input w-36"
              placeholder="Alias (e.g. ORG_A)"
              value={newAlias}
              onChange={(e) => setNewAlias(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addReplacement()}
            />
            <button
              onClick={addReplacement}
              disabled={!newOriginal.trim() || !newAlias.trim()}
              className="btn-secondary whitespace-nowrap"
            >
              Add
            </button>
          </div>
        </div>

        <div>
          <label className="label">Remembered Privacy Review Choices</label>
          <p className="text-xs text-gray-500 mb-3">
            Terms you already decided on a Privacy Review card. They are applied automatically, so the review only asks about new terms. Remove one to be asked about it again. Kept in your browser and glossary file, never sent to an AI.
          </p>

          {form.privacyDecisions.length === 0 ? (
            <p className="text-xs text-gray-400">Nothing remembered yet. Choices are added when you confirm a Privacy Review card.</p>
          ) : (
            <div className="space-y-3">
              {[
                {
                  decision: IGNORE,
                  title: "Not sensitive — sent to the AI as written",
                  open: true,
                  chip: "bg-amber-50 text-amber-800 border-amber-200",
                },
                {
                  decision: "anonymize",
                  title: "Anonymized automatically — new random alias each run",
                  open: false,
                  chip: "bg-obsidian-50 text-obsidian-700 border-obsidian-200",
                },
              ].map((group) => {
                const items = form.privacyDecisions.filter((item) => item.decision === group.decision);
                if (!items.length) return null;
                return (
                  <details key={group.decision} open={group.open} className="rounded-lg border border-gray-200 bg-gray-50 p-3" data-testid={`privacy-decisions-${group.decision}`}>
                    <summary className="cursor-pointer text-xs font-medium text-gray-700">
                      {group.title} ({items.length})
                    </summary>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {items.map((item) => (
                        <span key={item.text} className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-xs border ${group.chip}`}>
                          {item.text}
                          {item.restored ? ` → ${item.restored}` : ""}
                          <button
                            type="button"
                            onClick={() => forgetDecision(item.text)}
                            aria-label={`Forget choice for ${item.text}`}
                            title="Forget this choice and ask again"
                            className="opacity-60 hover:opacity-100 hover:text-red-600"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </span>
                      ))}
                    </div>
                    <button type="button" onClick={() => forgetDecisions(group.decision)} className="mt-2 text-xs text-red-500 hover:text-red-700">
                      Forget all {items.length}
                    </button>
                  </details>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label className="label">Common Corrections</label>
          <p className="text-xs text-gray-500 mb-3">
            Automatically fix recurring transcription errors before generating or saving (e.g. voice memo mishears "in" as "NI").
          </p>

          {form.corrections.length > 0 && (
            <div className="mb-3 space-y-1.5">
              {form.corrections.map((c, i) => (
                <div key={i} className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200 text-sm">
                  <span className="font-medium text-gray-800 flex-1">{c.find}</span>
                  <span className="text-gray-400">→</span>
                  <span className="font-medium text-gray-800 flex-1">{c.replace || <em className="text-gray-400">(delete)</em>}</span>
                  <button onClick={() => removeCorrection(i)} className="text-gray-400 hover:text-red-500 ml-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              className="input flex-1"
              placeholder="Find (e.g. in NI)"
              value={newFind}
              onChange={(e) => setNewFind(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCorrection()}
            />
            <input
              type="text"
              className="input flex-1"
              placeholder="Replace with (e.g. NI)"
              value={newReplace}
              onChange={(e) => setNewReplace(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCorrection()}
            />
            <button
              onClick={addCorrection}
              disabled={!newFind.trim()}
              className="btn-secondary whitespace-nowrap"
            >
              Add
            </button>
          </div>
        </div>

        <div>
          <label className="label">Accounts</label>
          <p className="text-xs text-gray-500 mb-3">
            Each account maps name aliases to a transcript archive subfolder. Aliases drive
            cross-folder search and auto-filing of vault-root notes. Keywords are account-specific
            terms (e.g. program names, product lines) that will be excluded from other accounts'
            summaries. EA / EP numbers let you tie each Enterprise Agreement or Purchase to the
            keywords that identify it, so the right number can be surfaced when those terms come up.
          </p>

          <div className="space-y-3">
            {form.accounts.map((a, i) => (
              <div key={i} className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="input flex-1"
                    placeholder="Account name (e.g. Acme Aerospace)"
                    value={a.name}
                    onChange={(e) => updateAccount(i, "name", e.target.value)}
                  />
                  <button
                    onClick={() => removeAccount(i)}
                    className="text-gray-400 hover:text-red-500 flex-shrink-0"
                    title="Remove account"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <input
                  type="text"
                  className="input"
                  placeholder="Archive folder (e.g. Acme Transcripts)"
                  value={a.archiveFolder}
                  onChange={(e) => updateAccount(i, "archiveFolder", e.target.value)}
                />
                <input
                  type="text"
                  className="input"
                  placeholder="Aliases, comma-separated (e.g. acme, aac)"
                  value={a.aliasesText}
                  onChange={(e) => updateAccount(i, "aliasesText", e.target.value)}
                />
                <input
                  type="text"
                  className="input"
                  placeholder="Keywords to exclude from other accounts (e.g. F-35, skunk works)"
                  value={a.keywordsText}
                  onChange={(e) => updateAccount(i, "keywordsText", e.target.value)}
                />
                <input
                  type="text"
                  className="input"
                  placeholder="Todoist tag for this account's tasks (defaults to the note's folder name)"
                  value={a.todoistLabel}
                  onChange={(e) => updateAccount(i, "todoistLabel", e.target.value)}
                />
                <input
                  type="text"
                  className="input"
                  placeholder="Email domains, comma-separated (e.g. acme.com) — auto-picks this account's folder for pasted threads"
                  value={a.emailDomainsText}
                  onChange={(e) => updateAccount(i, "emailDomainsText", e.target.value)}
                />

                {/* EA / EP agreement numbers, each tied to identifying keywords */}
                <div className="pt-2 mt-1 border-t border-gray-200">
                  <p className="text-xs font-medium text-gray-600 mb-1.5">EA / EP Numbers</p>
                  {(a.agreements || []).length > 0 && (
                    <div className="space-y-2 mb-2">
                      {a.agreements.map((g, gi) => (
                        <div key={gi} className="flex gap-2 items-start">
                          <select
                            value={g.type}
                            onChange={(e) => updateAgreement(i, gi, "type", e.target.value)}
                            className="input !w-16 flex-shrink-0"
                            title="Agreement type"
                          >
                            <option value="EA">EA</option>
                            <option value="EP">EP</option>
                          </select>
                          <input
                            type="text"
                            className="input w-32 flex-shrink-0"
                            placeholder="Number"
                            value={g.number}
                            onChange={(e) => updateAgreement(i, gi, "number", e.target.value)}
                          />
                          <input
                            type="text"
                            className="input flex-1"
                            placeholder="Keywords to look for, comma-separated"
                            value={g.keywordsText}
                            onChange={(e) => updateAgreement(i, gi, "keywordsText", e.target.value)}
                          />
                          <button
                            onClick={() => removeAgreement(i, gi)}
                            className="text-gray-400 hover:text-red-500 flex-shrink-0 mt-2"
                            title="Remove this number"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={() => addAgreement(i)}
                    className="text-xs text-obsidian-600 hover:text-obsidian-700 font-medium"
                  >
                    + Add EA / EP number
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2 mt-3">
            <button onClick={addAccount} className="btn-secondary">
              + Add account
            </button>
            <button
              onClick={handleSuggestKeywords}
              disabled={suggesting || !form.vaultPath.trim()}
              className="btn-secondary"
              title="Scan each account's folders for distinctive terms (sites, programs, contacts) to add as keywords"
            >
              {suggesting ? "Scanning notes…" : "🔍 Suggest keywords from my notes"}
            </button>
          </div>
          {suggestError && <p className="mt-2 text-sm text-red-600">{suggestError}</p>}

          {suggestions && (
            <div className="mt-3 rounded-lg border border-obsidian-200 bg-obsidian-50 p-3 space-y-3">
              <p className="text-xs text-gray-700">
                Terms that appear often in one account's notes and rarely elsewhere. Check the ones that
                are genuinely account-specific (sites, programs, people), then add them as keywords —
                they'll be scrubbed and redacted from every other account's reports.
              </p>
              {Object.entries(suggestions).every(([, terms]) => !terms.length) && (
                <p className="text-xs text-gray-500">No distinctive terms found — folders may be empty or terms already covered.</p>
              )}
              {Object.entries(suggestions).map(([account, terms]) =>
                terms.length ? (
                  <div key={account}>
                    <p className="text-xs font-semibold text-gray-800 mb-1">{account}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {terms.map(({ term, count }) => {
                        const picked = pickedTerms.has(`${account}||${term}`);
                        return (
                          <button
                            key={term}
                            type="button"
                            onClick={() => togglePicked(account, term)}
                            className={`px-2 py-0.5 rounded-full text-xs border transition-colors ${
                              picked
                                ? "bg-obsidian-600 text-white border-obsidian-600"
                                : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                            }`}
                            title={`${count} occurrences`}
                          >
                            {picked ? "✓ " : ""}{term} <span className={picked ? "text-obsidian-200" : "text-gray-400"}>×{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null
              )}
              <div className="flex gap-2">
                <button onClick={addPickedKeywords} disabled={!pickedTerms.size} className="btn-primary text-xs px-3 py-1.5">
                  Add {pickedTerms.size || ""} selected as keywords
                </button>
                <button onClick={() => { setSuggestions(null); setPickedTerms(new Set()); }} className="btn-secondary text-xs px-3 py-1.5">
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={handleSave}>Save Settings</button>
        </div>
      </div>
    </div>
  );
}
