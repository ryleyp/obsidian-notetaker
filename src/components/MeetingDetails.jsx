"use client";

import { useRef } from "react";

export default function MeetingDetails({ meetingTitle, setMeetingTitle, meetingContext, setMeetingContext }) {
  const rawNotesRef = useRef(null);

  function appendToRawNotes(text) {
    const prefix = meetingContext.trim() ? "\n" : "";
    setMeetingContext(`${meetingContext}${prefix}${text}`);
    requestAnimationFrame(() => rawNotesRef.current?.focus());
  }

  function insertBullet() {
    appendToRawNotes("- ");
  }

  function insertTimestamp() {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    appendToRawNotes(`- ${time} - `);
  }

  const wordCount = meetingContext.trim() ? meetingContext.trim().split(/\s+/).length : 0;

  return (
    <section className="panel p-6 sm:p-8" aria-labelledby="step-details">
      <StepHeader n={1} id="step-details" title="Meeting Details" description="Name the note. Start the title with the meeting date." />

      <div className="space-y-6">
        <div>
          <label htmlFor="meeting-title" className="label">Meeting Title</label>
          <input
            id="meeting-title"
            name="meetingTitle"
            type="text"
            autoComplete="off"
            className="input"
            placeholder="e.g. 2026-06-05 - Acme Kickoff…"
            value={meetingTitle}
            onChange={(e) => setMeetingTitle(e.target.value)}
          />
          {meetingTitle && (
            <p className="mt-2 flex min-w-0 items-center gap-1.5 text-sm text-gray-500">
              <span className="flex-shrink-0">File name</span>
              <span className="truncate font-mono text-xs text-gray-700">{meetingTitle}.md</span>
            </p>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-end justify-between gap-3">
            <label htmlFor="meeting-context" className="label mb-0">
              Your Notes and Context <span className="font-normal text-gray-500">(Optional)</span>
            </label>
            <div className="flex items-center gap-1">
              <button type="button" onClick={insertBullet} className="btn-ghost text-xs">Bullet</button>
              <button type="button" onClick={insertTimestamp} className="btn-ghost text-xs">Timestamp</button>
              {meetingContext && (
                <button type="button" onClick={() => setMeetingContext("")} className="btn-ghost text-xs">Clear</button>
              )}
            </div>
          </div>
          <textarea
            id="meeting-context"
            name="meetingContext"
            ref={rawNotesRef}
            className="input resize-y text-sm leading-relaxed"
            rows={5}
            placeholder={"e.g. Quarterly sync with Dana (Acme EA admin) and Jordan.\nWho led: Jordan (FAE) ran the demo; I observed. Saying who led decides which action items are yours.\nMy notes: Dana wants the SL Pro rollout confirmed before August…"}
            value={meetingContext}
            onChange={(e) => setMeetingContext(e.target.value)}
          />
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-gray-500">
            <span className="tabular-nums">{wordCount.toLocaleString()} words</span>
            <span>Cited in the note as N1, N2 and so on</span>
          </div>
        </div>
      </div>
    </section>
  );
}

// Step number in a quiet outlined circle. Kept as a named export because
// other screens import it.
export function StepBadge({ n }) {
  return <span className="step-number" aria-hidden="true">{n}</span>;
}

export function StepHeader({ n, id, title, description, aside }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {n != null && <span className="mt-0.5"><StepBadge n={n} /></span>}
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold text-gray-900">
            {n != null && <span className="sr-only">Step {n}: </span>}
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-gray-500">{description}</p>}
        </div>
      </div>
      {aside}
    </div>
  );
}
