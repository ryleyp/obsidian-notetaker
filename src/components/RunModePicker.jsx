"use client";

import ModelPicker from "@/components/ModelPicker";
import { titleCase } from "@/components/titleCase";
import { isOpenAIModel, missingProviderKey, modelDisplayName, providerLabel } from "@/lib/models";
import { runMode, RUN_MODES } from "@/lib/runModes";

export default function RunModePicker({
  value, onChange, estimatedCost, alternateEstimatedCost, model,
  reviewModel, onReviewModelChange, settings, allowFlagged = false, disabled = false,
}) {
  const modes = allowFlagged ? RUN_MODES : RUN_MODES.filter((mode) => mode.id !== "flagged");
  const selected = runMode(value);
  const otherCost = alternateEstimatedCost ?? estimatedCost;
  const reviewCost = selected.id === "flagged" ? otherCost * 0.25 : otherCost;
  const total = estimatedCost == null ? null : selected.id === "quick" ? estimatedCost : estimatedCost + reviewCost;
  // Only warn when at least one key is in Settings; with none, the keys are
  // presumably server-side in .env.local and every model would look broken.
  const anyKeyInSettings = Boolean(settings?.apiKey || settings?.openaiApiKey);
  const reviewerKeyMissing = anyKeyInSettings && missingProviderKey(reviewModel, settings);
  const usd = (amount) => `$${amount.toFixed(4)}`;
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-medium text-gray-800">Run Mode</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {modes.map((mode) => (
          <label
            key={mode.id}
            className={`cursor-pointer rounded-lg border p-3 transition-colors duration-150 ${
              value === mode.id ? "border-obsidian-600 bg-obsidian-50 ring-1 ring-inset ring-obsidian-600" : "border-hairline bg-white hover:bg-paper-warm"
            } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
          >
            <span className="flex items-start gap-2.5">
              <input type="radio" name="run-mode" value={mode.id} checked={value === mode.id} onChange={() => onChange(mode.id)} disabled={disabled} className="mt-0.5 accent-obsidian-600" />
              <span>
                <span className="block text-sm font-medium text-gray-900">{titleCase(mode.label)}</span>
                <span className="text-sm text-gray-600">{mode.description}</span>
              </span>
            </span>
          </label>
        ))}
      </div>
      {selected.id !== "quick" && onReviewModelChange && (
        <div className="space-y-1">
          <label className="flex items-center gap-2">
            <span className="whitespace-nowrap text-sm font-medium text-gray-700">Review With</span>
            <ModelPicker model={reviewModel} setModel={onReviewModelChange} compact ariaLabel="Review model" />
          </label>
          {reviewerKeyMissing && (
            <p className="text-sm text-amber-800">
              There is no {providerLabel(reviewModel)} key in Settings, so the review step will fail after the note is written. Add the key in Settings,
              set <code className="rounded bg-amber-50 px-1">{isOpenAIModel(reviewModel) ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"}</code> in <code className="rounded bg-amber-50 px-1">.env.local</code>, or choose a reviewer you have a key for.
            </p>
          )}
        </div>
      )}
      {total != null && <p className="text-sm text-gray-500 tabular-nums">
        Estimated cost: {modelDisplayName(model)} about {usd(estimatedCost)}
        {selected.id !== "quick" && <>, plus {modelDisplayName(reviewModel)} about {usd(reviewCost)}, for about <span className="font-medium text-gray-700">{usd(total)}</span> in total</>}.
        {" "}Actual usage varies.
      </p>}
    </fieldset>
  );
}
