"use client";

import { useEffect, useState } from "react";

const MODES = [
  { id: "new", label: "Meeting Notes" },
  { id: "email", label: "Email" },
  { id: "teams", label: "Teams" },
  { id: "status", label: "Account Status" },
  { id: "mapping", label: "Mapping" },
  { id: "sl-status", label: "SL Status" },
  { id: "csm-activity", label: "EA Activity" },
  { id: "goals", label: "Goals" },
  { id: "health-score", label: "Health Score" },
];

// A flat notebook mark: a page with a folded corner and two ruled lines.
function Mark() {
  return (
    <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-obsidian-800 text-white" aria-hidden="true">
      <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 2.5h5.5L12 5v8.5H4z" />
        <path d="M6.25 8h3.5M6.25 10.5h3.5" />
      </svg>
    </span>
  );
}

export default function Header({ onSettingsClick, isSettingsOpen, mode, onModeChange }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch (e) {}
  };

  return (
    <header className="app-header sticky top-0 z-20 border-b border-hairline bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
        <div className="flex flex-shrink-0 items-center gap-2.5">
          <Mark />
          <span className="hidden whitespace-nowrap text-sm font-semibold text-gray-900 xl:block" translate="no">Obsidian Meeting Notes</span>
        </div>

        <nav aria-label="Workspace" className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex w-max items-center gap-0.5">
            {MODES.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onModeChange(item.id)}
                  aria-current={mode === item.id ? "page" : undefined}
                  className="nav-item"
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex flex-shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            title={dark ? "Switch to light mode" : "Switch to dark mode"}
            className="btn-ghost h-9 w-9 px-0"
          >
            {dark ? (
              <svg className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="4" />
                <path strokeLinecap="round" d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
              </svg>
            ) : (
              <svg className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={onSettingsClick}
            aria-expanded={isSettingsOpen}
            className={`btn-ghost h-9 gap-1.5 px-2.5 ${isSettingsOpen ? "bg-paper-surface text-gray-900" : ""}`}
          >
            <svg className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>
    </header>
  );
}
