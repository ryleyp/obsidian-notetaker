"use client";

import { useState, useEffect } from "react";
import { StepHeader } from "@/components/MeetingDetails";
import { AlertIcon, CheckIcon, FolderIcon, PathCrumbs, SearchIcon, Spinner, VaultIcon } from "@/components/icons";
import { apiFetch, approveLocalPaths } from "@/lib/apiClient";

const folderCache = new Map();

export default function FolderSelector({ vaultPath, selectedFolder, onSelect, onSettingsClick, stepNumber = 3, title = "Destination Folder", description = "Choose the vault folder for this note", selectedLabel = "Selected Folder" }) {
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  // Bumped by Try Again to reload the folder list after an error.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!vaultPath) {
      setFolders([]);
      setError(null);
      setLoading(false);
      return;
    }
    const cached = folderCache.get(vaultPath);
    if (cached) {
      setFolders(cached);
      setError(null);
      setLoading(false);
      return;
    }
    let canceled = false;
    setLoading(true);
    setError(null);
    approveLocalPaths({ vaultPath })
      .then(() => apiFetch(`/api/folders?vaultPath=${encodeURIComponent(vaultPath)}`))
      .then((r) => r.json())
      .then((data) => {
        if (data.error) throw new Error(data.error);
        const nextFolders = data.folders || [];
        folderCache.set(vaultPath, nextFolders);
        if (!canceled) setFolders(nextFolders);
      })
      .catch((e) => {
        if (!canceled) setError(e.message);
      })
      .finally(() => {
        if (!canceled) setLoading(false);
      });
    return () => {
      canceled = true;
    };
  }, [vaultPath, reloadKey]);

  function retry() {
    folderCache.delete(vaultPath);
    setReloadKey((key) => key + 1);
  }

  const filteredFolders = folders.filter((f) =>
    f.path.toLowerCase().includes(search.toLowerCase()) ||
    f.name.toLowerCase().includes(search.toLowerCase())
  );

  const searching = search.trim().length > 0;
  const headingId = `folder-step-${stepNumber}`;

  return (
    <section className="panel p-6 sm:p-8" aria-labelledby={headingId}>
      <StepHeader n={stepNumber} id={headingId} title={title} description={description} />

      {!vaultPath ? (
        <div className="notice flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <VaultIcon className="mt-0.5 h-4 w-4 text-gray-500" />
            <div>
              <p className="font-medium text-gray-900">Connect Your Vault First</p>
              <p className="text-gray-600">Add your Obsidian vault path in Settings to see its folders here.</p>
            </div>
          </div>
          {onSettingsClick && (
            <button type="button" onClick={onSettingsClick} className="btn-secondary whitespace-nowrap">
              Open Settings
            </button>
          )}
        </div>
      ) : loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-gray-500" role="status">
          <Spinner className="h-4 w-4" />
          Loading vault folders…
        </div>
      ) : error ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm">
          <div className="flex items-start gap-2.5">
            <AlertIcon className="mt-0.5 h-4 w-4 text-red-600" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-red-900">Couldn’t Load Your Vault Folders</p>
              <p className="mt-0.5 break-words text-red-800">{error}</p>
              <p className="mt-1 text-red-800">Check that the vault path in Settings is correct and the folder is reachable, then try again.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={retry} className="btn-secondary">Try Again</button>
                {onSettingsClick && <button type="button" onClick={onSettingsClick} className="btn-secondary">Open Settings</button>}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-paper-surface px-3 py-2.5" aria-live="polite">
            <span className="text-sm text-gray-600">{selectedLabel}</span>
            <PathCrumbs path={selectedFolder} className="bg-white" />
          </div>

          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              name="folderSearch"
              aria-label="Search folders"
              autoComplete="off"
              className="input pl-9"
              placeholder="Search folders…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="overflow-hidden rounded-lg border border-hairline">
            {filteredFolders.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-gray-500">No folders match “{search}”. Try a shorter search.</p>
            ) : (
              <ul className="max-h-80 overflow-y-auto py-1" aria-label="Vault folders">
                {filteredFolders.map((folder) => {
                  const selected = selectedFolder === folder.path;
                  const isRoot = !folder.path;
                  const parent = folder.path.includes("/") ? folder.path.slice(0, folder.path.lastIndexOf("/")) : "";
                  const indent = searching ? 0 : Math.max(folder.depth + 1, 0);
                  return (
                    <li key={folder.path}>
                      <button
                        type="button"
                        onClick={() => onSelect(folder.path)}
                        aria-label={isRoot ? "Vault root" : folder.path}
                        aria-pressed={selected}
                        className={`flex w-full min-w-0 items-center gap-2 py-2 pr-3 text-left text-sm transition-colors duration-150 ${
                          selected ? "bg-obsidian-50 text-gray-900" : "text-gray-700 hover:bg-paper-warm"
                        }`}
                        style={{ paddingLeft: `${12 + indent * 20}px` }}
                      >
                        {isRoot
                          ? <VaultIcon className={`h-4 w-4 ${selected ? "text-obsidian-700" : "text-gray-400"}`} />
                          : <FolderIcon className={`h-4 w-4 ${selected ? "text-obsidian-700" : "text-gray-400"}`} />}
                        <span className={`truncate ${selected ? "font-medium" : ""}`}>{isRoot ? "Vault Root" : folder.name}</span>
                        {searching && parent && <span className="truncate text-xs text-gray-500">{parent}</span>}
                        {selected && <CheckIcon className="ml-auto h-4 w-4 text-obsidian-700" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {!selectedFolder && (
            <p className="text-sm text-gray-500">Notes save to the top of the vault until you choose a folder.</p>
          )}
        </div>
      )}
    </section>
  );
}
