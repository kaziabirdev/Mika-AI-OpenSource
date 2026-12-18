import React, { useEffect, useState } from 'react';
import { ShieldCheck, ChevronDown, Cpu, Cloud, X } from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';
import { loadConnectedCloudModels } from '../../utils/cloudModelLoader';

const MAX_MODELS = 5;
const chip = (active, extra = '') =>
  `inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border cursor-pointer transition-colors ${extra} ${
    active
      ? 'bg-sky-600 text-white border-sky-600'
      : 'bg-[var(--mika-surface)] text-[var(--mika-text)] border-[var(--mika-border)] hover:border-sky-500/40'
  }`;

export default function EvalModelPicker({ selectedModels, onChangeSelected, internetEnabled = true }) {
  const [localModels, setLocalModels] = useState([]);
  const [cloudModels, setCloudModels] = useState([]);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/llm/models`);
        if (res.ok) {
          const map = (await res.json())?.models || {};
          setLocalModels(
            Object.entries(map)
              .filter(([, v]) => v?.downloaded)
              .map(([id, v]) => ({ id, label: v.name || id, provider: 'local', is_cloud: false }))
          );
        }
      } catch {}
      const clouds = await loadConnectedCloudModels({ internetEnabled, perProviderLimit: 8 });
      setCloudModels(clouds);
    };
    load();
  }, [internetEnabled]);

  const toggleModel = (model) => {
    const exists = selectedModels.some((m) => m.id === model.id);
    if (exists) onChangeSelected(selectedModels.filter((m) => m.id !== model.id));
    else if (selectedModels.length < MAX_MODELS) onChangeSelected([...selectedModels, model]);
  };

  const moveModel = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= selectedModels.length) return;
    const copy = [...selectedModels];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChangeSelected(copy);
  };

  return (
    <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)]/60 p-3 mb-3 space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-[var(--mika-text-muted)] mr-1">
          Queue ({selectedModels.length}/{MAX_MODELS}):
        </span>
        {selectedModels.length === 0 && (
          <span className="text-[11px] text-[var(--mika-text-muted)]">Pick models below — one model at a time.</span>
        )}
        {selectedModels.map((m, idx) => (
          <span key={m.id} className={chip(true)}>
            <span className="font-mono text-[9px] opacity-70">#{idx + 1}</span>
            <span className="max-w-[120px] truncate">{m.label}</span>
            <button type="button" onClick={() => moveModel(idx, -1)} disabled={idx === 0} className="disabled:opacity-30">
              <ChevronDown className="w-3 h-3 rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => moveModel(idx, 1)}
              disabled={idx === selectedModels.length - 1}
              className="disabled:opacity-30"
            >
              <ChevronDown className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => toggleModel(m)}>
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1 composer-scrollbar">
        {[...localModels, ...cloudModels].length === 0 && (
          <span className="text-[11px] text-[var(--mika-text-muted)]">
            Download a local GGUF model or connect a Cloud API key to evaluate.
          </span>
        )}
        {[...localModels, ...cloudModels].map((m) => {
          const active = selectedModels.some((s) => s.id === m.id);
          const disabled = !internetEnabled && m.is_cloud;
          return (
            <button
              key={`${m.provider}:${m.id}`}
              type="button"
              disabled={disabled}
              onClick={() => toggleModel(m)}
              title={disabled ? 'Cloud models need internet enabled' : undefined}
              className={chip(active, disabled ? 'opacity-40 cursor-not-allowed' : '')}
            >
              {m.is_cloud ? <Cloud className="w-3 h-3 text-sky-500" /> : <Cpu className="w-3 h-3 text-emerald-500" />}
              <span className="max-w-[140px] truncate">{m.label}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5 text-[10px] text-emerald-700 dark:text-emerald-300">
        <ShieldCheck className="w-3 h-3" />
        Safe Sequential Queue · local GGUF models are unloaded between runs
      </div>
    </div>
  );
}
