"use client";

import { AUTO_MODEL, MODEL_OPTIONS, MODEL_TIERS, PROVIDERS, TIER_MODELS, modelDisplayName, modelRateLabel } from "@/lib/models";
import { titleCase } from "@/components/titleCase";

// Both providers get the same three tiers, the same layout, and the same
// amount of space. Nothing here marks one of them as the recommended choice.

function Tile({ selected, onClick, title, sub, price, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`rounded-lg border px-3 py-2.5 text-left transition-colors duration-150 ${className} ${
        selected
          ? "border-obsidian-600 bg-obsidian-50 ring-1 ring-inset ring-obsidian-600"
          : "border-hairline bg-white hover:border-hairline-strong hover:bg-paper-warm"
      }`}
    >
      <span className="block text-sm font-medium text-gray-900">{title}</span>
      <span className="block text-xs text-gray-600">{sub}</span>
      <span className="mt-0.5 block text-xs text-gray-500 tabular-nums">{price}</span>
    </button>
  );
}

export default function ModelPicker({ model, setModel, compact = false, ariaLabel = "AI model" }) {
  if (compact) {
    return (
      <select aria-label={ariaLabel} value={model} onChange={(event) => setModel(event.target.value)} className="input !w-auto py-1.5 text-sm">
        <option value={AUTO_MODEL}>Auto (routes each task)</option>
        {PROVIDERS.map((provider) => (
          <optgroup key={provider} label={provider === "Claude" ? "Anthropic (Claude)" : "OpenAI (ChatGPT)"}>
            {MODEL_OPTIONS.filter((item) => item.provider === provider).map((item) => (
              <option key={item.id} value={item.id}>{item.label} · {modelRateLabel(item.id)}</option>
            ))}
          </optgroup>
        ))}
      </select>
    );
  }

  const tierModels = PROVIDERS.flatMap((provider) => Object.values(TIER_MODELS[provider]));
  const isPreset = model === AUTO_MODEL || tierModels.includes(model);

  return (
    <div className="w-full space-y-4">
      <Tile
        selected={model === AUTO_MODEL}
        onClick={() => setModel(AUTO_MODEL)}
        title="Auto"
        sub="Routes each task to a provider you have set up"
        price="Price depends on the routed model"
        className="w-full"
      />

      {PROVIDERS.map((provider) => (
        <div key={provider}>
          <p className="mb-1.5 text-sm font-medium text-gray-600">{provider}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {MODEL_TIERS.map((tier) => {
              const id = TIER_MODELS[provider][tier.id];
              return (
                <Tile
                  key={id}
                  selected={model === id}
                  onClick={() => setModel(id)}
                  title={titleCase(tier.label)}
                  sub={modelDisplayName(id)}
                  price={modelRateLabel(id)}
                />
              );
            })}
          </div>
        </div>
      ))}

      <details open={!isPreset} className="group">
        <summary className="cursor-pointer text-sm font-medium text-gray-600 hover:text-gray-900">All Models</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {PROVIDERS.map((provider) => (
            <div key={provider} className="rounded-lg border border-hairline p-2">
              <p className="mb-1 px-2 text-sm font-medium text-gray-800">{provider}</p>
              <div className="space-y-0.5">
                {MODEL_OPTIONS.filter((item) => item.provider === provider).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setModel(item.id)}
                    aria-pressed={model === item.id}
                    className={`w-full rounded-md px-2 py-1.5 text-left transition-colors duration-150 ${model === item.id ? "bg-obsidian-50 ring-1 ring-inset ring-obsidian-600" : "hover:bg-paper-warm"}`}
                  >
                    <span className="flex justify-between gap-2 text-sm"><span className="font-medium text-gray-900">{item.label}</span><span className="text-gray-600">{item.sub}</span></span>
                    <span className="block text-xs text-gray-500 tabular-nums">{modelRateLabel(item.id)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
