"use client";

import { useEffect, useState } from "react";
import { DEFAULT_ACCOUNTS } from "@/lib/accounts";
import { mergeFileConfigIntoSettings } from "@/lib/settings";
import { apiFetch, approveLocalPaths } from "@/lib/apiClient";
import { AUTO_MODEL } from "@/lib/models";

const BROWSER_KEY = "obsidian-notes-settings";
const API_KEY_KEY = "obsidian-notes-api-key";

export const EMPTY_SETTINGS = {
  vaultPath: "",
  transcriptsPath: "",
  apiKey: "",
  openaiApiKey: "",
  goals: [],
  // Notes file into FY<year> subfolders inside their account folder; reading
  // always spans the whole account, so this only changes where writes land.
  fiscalYearFolders: true,
  todoistApiToken: "",
  todoistProject: "",
  // Local deterministic detection always runs. The optional AI second pass is
  // off by default because it can see residual names the local pass missed.
  aiPrivacyScan: false,
  replacements: [],
  // Privacy Review decisions already made, so the card only asks about new
  // terms. Stored with the glossary: it holds real names.
  privacyDecisions: [],
  corrections: [],
  accounts: DEFAULT_ACCOUNTS,
  ownerNames: [],
  ownerPronouns: "",
};

// Settings live in two places, deliberately:
//   - localStorage  everything, including the API key, so it survives
//     app restarts (this app only ever runs on the CSM's own machine)
//   - notetaker-config.json / notetaker-glossary.json in the transcripts
//     folder, so the glossary and account roster survive a cache clear and
//     travel between machines
export function useAppSettings({ onSettingsSaved } = {}) {
  const [settings, setSettings] = useState(EMPTY_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [initialModel, setInitialModel] = useState(null);

  function persistBrowserSettings(nextSettings) {
    localStorage.setItem(BROWSER_KEY, JSON.stringify(nextSettings));
  }

  // Write the portable glossary (replacements, corrections, accounts) to a file.
  function persistConfig(s) {
    const dir = s.transcriptsPath || s.vaultPath;
    if (!dir) return;
    approveLocalPaths(s)
      .then(() => apiFetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: dir,
          config: {
            accounts: s.accounts || DEFAULT_ACCOUNTS,
            corrections: s.corrections || [],
            ownerNames: s.ownerNames || [],
            ownerPronouns: s.ownerPronouns || "",
            goals: s.goals || [],
          },
          glossary: {
            replacements: s.replacements || [],
            privacyDecisions: s.privacyDecisions || [],
          },
        }),
      }))
      .catch(() => {});
  }

  useEffect(() => {
    let base;
    try {
      const stored = localStorage.getItem(BROWSER_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        // One-time move from Opus to Auto when Auto became the default.
        // Runs once: picking Opus again afterwards is kept.
        if (!parsed.autoDefaultApplied) {
          if (typeof parsed.model === "string" && parsed.model.startsWith("claude-opus-")) parsed.model = AUTO_MODEL;
          parsed.autoDefaultApplied = true;
          localStorage.setItem(BROWSER_KEY, JSON.stringify(parsed));
        }
        // Migration: some earlier builds kept the key in sessionStorage only.
        const sessionApiKey = sessionStorage.getItem(API_KEY_KEY) || "";
        base = { ...EMPTY_SETTINGS, ...parsed, apiKey: parsed.apiKey || sessionApiKey };
        setSettings(base);
        if (!parsed.apiKey && sessionApiKey) {
          localStorage.setItem(BROWSER_KEY, JSON.stringify({ ...parsed, apiKey: sessionApiKey }));
        }
        if (parsed.model) setInitialModel(parsed.model);
        if (!parsed.vaultPath) setShowSettings(true);
      } else {
        setShowSettings(true);
      }
    } catch {
      setShowSettings(true);
    }

    // Merge the durable config file (source of truth across machines).
    const dir = base?.transcriptsPath || base?.vaultPath;
    if (!dir) return;
    (async () => {
      try {
        await approveLocalPaths(base);
        const res = await apiFetch(`/api/config?path=${encodeURIComponent(dir)}`);
        const data = await res.json();
        if (data.config) {
          setSettings((prev) => {
            const merged = mergeFileConfigIntoSettings(prev, data.config);
            persistBrowserSettings(merged);
            return merged;
          });
        }
      } catch {
        // File-based glossary is best-effort; localStorage remains the fallback.
      }
    })();
  }, []);

  // Targeted accounts update (e.g. the bleed-feedback flow adding keywords)
  // without opening the full settings panel.
  function updateAccounts(accounts) {
    setSettings((prev) => {
      const merged = { ...prev, accounts };
      persistBrowserSettings(merged);
      persistConfig(merged);
      return merged;
    });
  }

  async function saveSettings(newSettings) {
    const merged = { replacements: [], ...newSettings, autoDefaultApplied: true };
    try {
      await approveLocalPaths(merged);
      setSettings(merged);
      persistBrowserSettings(merged);
      sessionStorage.removeItem(API_KEY_KEY);
      persistConfig(merged);
      setShowSettings(false);
      onSettingsSaved?.(merged);
    } catch (error) {
      alert(`Failed to approve local paths: ${error.message}`);
    }
  }

  // Applies a settings patch, persisting to both browser and config file, and
  // returns the merged result.
  //
  // The merge is computed from the current `settings` rather than inside the
  // setState updater: callers need the merged object back immediately (the
  // sanitize flow feeds the new replacement list straight into generation),
  // and an updater function is not guaranteed to have run by the time this
  // returns.
  function applySettingsPatch(patch) {
    const next = { ...settings, ...patch };
    setSettings(next);
    persistBrowserSettings(next);
    persistConfig(next);
    return next;
  }

  return {
    settings,
    setSettings,
    showSettings,
    setShowSettings,
    initialModel,
    saveSettings,
    updateAccounts,
    applySettingsPatch,
    persistBrowserSettings,
    persistConfig,
  };
}
