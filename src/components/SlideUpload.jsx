"use client";

import { useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { calcCost, formatCost, providerLabel, resolveAutoModel } from "@/lib/models";
import { MAX_SLIDES } from "@/lib/slides";
import { prepareSlideImage } from "@/lib/slideImages";
import { isPdfFile, pdfToSlides } from "@/lib/slidePdf";

// Screenshots of the deck shown in a meeting. Each one is read into text the
// moment it lands, so by the time the CSM presses Generate the slides are
// already ordinary sources — cited [S#], pseudonymized, saved with the
// transcript — and the images themselves are never sent again.

export default function SlideUpload({ slides, setSlides, settings, model }) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");
  const [cost, setCost] = useState(null);
  const [allowImageUpload, setAllowImageUpload] = useState(false);
  const [rendering, setRendering] = useState(""); // "deck.pdf · page 3 of 12" while a PDF is being drawn
  const inputRef = useRef(null);
  const busy = slides.some((slide) => slide.status === "reading");
  const resolvedModel = resolveAutoModel(model, { apiKey: settings.apiKey, openaiApiKey: settings.openaiApiKey });

  function patch(id, changes) {
    setSlides((current) => current.map((slide) => (slide.id === id ? { ...slide, ...changes } : slide)));
  }

  async function readSlides(batch) {
    if (!batch.length) return;
    setSlides((current) => current.map((slide) => (batch.some((b) => b.id === slide.id) ? { ...slide, status: "reading", error: "" } : slide)));
    try {
      const res = await apiFetch("/api/describe-slides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slides: batch.map(({ id, name, mediaType, data }) => ({ id, name, mediaType, data })),
          model,
          apiKey: settings.apiKey || undefined,
          openaiApiKey: settings.openaiApiKey || undefined,
          allowUnredactedImages: true,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Reading slides failed");
      for (const read of result.slides || []) {
        patch(read.id, read.error ? { status: "failed", error: read.error } : { status: "done", text: read.text });
      }
      if (result.usage) setCost((previous) => {
        const next = calcCost(result.usage, result.model);
        return previous ? { ...next, cost: previous.cost + next.cost } : next;
      });
    } catch (e) {
      for (const slide of batch) patch(slide.id, { status: "failed", error: e.message });
    }
  }

  // Screenshots and PDFs mix freely; a PDF expands into one slide per page
  // and counts page by page against the per-meeting cap.
  async function addFiles(fileList) {
    setError("");
    const files = [...(fileList || [])];
    if (!files.length) return;
    if (!allowImageUpload) {
      setError("Confirm that you reviewed and cropped sensitive image content before uploading slides.");
      return;
    }
    let room = MAX_SLIDES - slides.length;
    if (room <= 0) { setError(`At most ${MAX_SLIDES} slides per meeting.`); return; }

    const prepared = [];
    const problems = [];
    for (const file of files) {
      if (room <= 0) { problems.push(`${file.name} left out because the ${MAX_SLIDES}-slide limit is reached.`); continue; }
      try {
        if (isPdfFile(file)) {
          setRendering(`${file.name} · rendering…`);
          const { slides: pages, skippedPages } = await pdfToSlides(file, {
            maxPages: room,
            onProgress: ({ done, of }) => setRendering(`${file.name} · page ${done} of ${of}`),
          });
          prepared.push(...pages);
          room -= pages.length;
          if (skippedPages > 0) problems.push(`${file.name}: only the first ${pages.length} of ${pages.length + skippedPages} pages fit under the ${MAX_SLIDES}-slide limit.`);
        } else {
          prepared.push(await prepareSlideImage(file));
          room -= 1;
        }
      } catch (e) {
        problems.push(e.message);
      } finally {
        setRendering("");
      }
    }
    if (problems.length) setError(problems.join(" "));
    if (!prepared.length) return;
    setSlides((current) => [...current, ...prepared]);
    await readSlides(prepared);
  }

  function remove(id) {
    setSlides((current) => current.filter((slide) => slide.id !== id));
  }

  function move(id, direction) {
    setSlides((current) => {
      const index = current.findIndex((slide) => slide.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  const doneCount = slides.filter((slide) => slide.status === "done").length;
  const failed = slides.filter((slide) => slide.status === "failed");

  return (
    <div className="mt-6 space-y-3 border-t border-hairline pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-prose">
          <p className="text-sm font-medium text-gray-900">Slides Shown in the Meeting <span className="font-normal text-gray-500">(Optional)</span></p>
          <p className="mt-0.5 text-sm text-gray-500">
            Add screenshots or the deck as a PDF. {providerLabel(resolvedModel)} reads each slide into text once, and the note
            can cite it as S1, S2 and so on, including figures nobody read aloud.
          </p>
        </div>
        {cost && <span className="whitespace-nowrap font-mono text-xs text-gray-500">{formatCost(cost)}</span>}
      </div>

      <div
        role="button"
        tabIndex={0}
        aria-label="Add slide screenshots or a PDF of the deck"
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => { e.preventDefault(); setIsDragging(false); addFiles(e.dataTransfer.files); }}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
        className={`dropzone cursor-pointer px-4 py-4 text-center ${
          isDragging ? "border-obsidian-400 bg-obsidian-50" : "hover:bg-paper-warm"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
        />
        <p className="text-sm text-gray-700">{rendering || "Drop slide screenshots or a PDF here, or choose files"}</p>
        <p className="mt-1 text-xs text-gray-500">PNG, JPEG, WebP or PDF. Resized to 1600&nbsp;px. Up to {MAX_SLIDES} slides per meeting.</p>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-600">
        <input
          type="checkbox"
          checked={allowImageUpload}
          onChange={(event) => setAllowImageUpload(event.target.checked)}
          className="mt-0.5 h-4 w-4 rounded accent-obsidian-600"
        />
        <span>
          I reviewed and cropped these images. Images cannot be anonymized, so they are sent to the selected AI as they are.
        </span>
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {slides.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm text-gray-500" aria-live="polite">
            <span className="tabular-nums">
              {doneCount} of {slides.length} read{busy ? ", reading…" : ""}{failed.length ? `, ${failed.length} failed` : ""}
            </span>
            {failed.length > 0 && !busy && (
              <button type="button" onClick={() => readSlides(failed)} className="link">Retry Failed Slides</button>
            )}
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {slides.map((slide, index) => (
              <li key={slide.id} className="overflow-hidden rounded-lg border border-hairline bg-white">
                {/* A local data URL preview; next/image has nothing to optimize here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={slide.previewUrl} alt={`Slide ${index + 1}`} width={320} height={180} className="aspect-video w-full bg-paper-surface object-cover" />
                <div className="space-y-1 p-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-medium text-gray-800" title={slide.name}>S{index + 1} · {slide.name}</span>
                    <span
                      className={`flex-shrink-0 text-xs ${
                        slide.status === "done" ? "text-obsidian-700" : slide.status === "failed" ? "text-red-700" : "text-gray-500"
                      }`}
                      title={slide.error || (slide.status === "done" ? `${slide.text.length} characters read` : "")}
                    >
                      {slide.status === "reading" ? "Reading…" : slide.status === "done" ? "Read" : slide.status === "failed" ? "Failed" : slide.status}
                    </span>
                  </div>
                  {slide.status === "done" && (
                    <details>
                      <summary className="cursor-pointer text-xs text-gray-500">What Was Read</summary>
                      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-xs leading-snug text-gray-700">{slide.text}</pre>
                    </details>
                  )}
                  {slide.status === "failed" && <p className="text-xs text-red-700">{slide.error}</p>}
                  <div className="flex items-center gap-1 text-xs text-gray-500">
                    <button type="button" onClick={() => move(slide.id, -1)} disabled={index === 0} className="btn-ghost px-1.5 text-xs" aria-label={`Move slide ${index + 1} earlier`}>Earlier</button>
                    <button type="button" onClick={() => move(slide.id, 1)} disabled={index === slides.length - 1} className="btn-ghost px-1.5 text-xs" aria-label={`Move slide ${index + 1} later`}>Later</button>
                    <button type="button" onClick={() => remove(slide.id)} className="btn-ghost ml-auto px-1.5 text-xs text-red-700 hover:text-red-800">Remove</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
