import React, { useState, useEffect } from 'react';
import { ShieldCheck, Zap, X, ArrowUp, ArrowDown, Cpu, Cloud } from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';
import { loadConnectedCloudModels } from '../../utils/cloudModelLoader';

export default function ArenaModelPicker({
  selectedModels = [],
  onChangeSelected,
  executionMode = 'sequential',
  onChangeExecutionMode,
  internetEnabled = true
}) {
  const [availableLocal, setAvailableLocal] = useState([]);
  const [availableCloud, setAvailableCloud] = useState([]);

  useEffect(() => {
    const loadCatalog = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/llm/models`);
        if (res.ok) {
          const data = await res.json();
          const map = data?.models || {};
          const locals = Object.entries(map)
            .filter(([, v]) => v?.downloaded)
            .map(([id, v]) => ({
              id,
              label: v.name || id,
              provider: 'local',
              is_cloud: false
            }));
          setAvailableLocal(locals);
        }
      } catch {}

      const clouds = await loadConnectedCloudModels({ internetEnabled, perProviderLimit: 12 });
      setAvailableCloud(clouds);
    };
    loadCatalog();
  }, [internetEnabled]);

  const allOptions = [...availableLocal, ...availableCloud];
  const hasLocalSelected = selectedModels.some((m) => !m.is_cloud);

  useEffect(() => {
    if (hasLocalSelected && executionMode !== 'sequential') {
      onChangeExecutionMode?.('sequential');
    }
  }, [hasLocalSelected, executionMode, onChangeExecutionMode]);

  const toggleModel = (opt) => {
    const exists = selectedModels.some((m) => m.id === opt.id);
    if (exists) {
      onChangeSelected(selectedModels.filter((m) => m.id !== opt.id));
    } else if (selectedModels.length < 6) {
      onChangeSelected([...selectedModels, opt]);
    }
  };

  const moveSelected = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= selectedModels.length) return;
    const copy = [...selectedModels];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onChangeSelected(copy);
  };

  return (
    <div className="space-y-2.5">
      {/* Safety Mode Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
          <ShieldCheck className="w-3.5 h-3.5" />
          Safe Sequential Queue (RAM-Protected)
        </span>

        {!hasLocalSelected && selectedModels.length >= 2 && (
          <button
            type="button"
            onClick={() =>
              onChangeExecutionMode?.(executionMode === 'parallel_cloud' ? 'sequential' : 'parallel_cloud')
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
              executionMode === 'parallel_cloud'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border-[var(--mika-border)]'
            }`}
          >
            <Zap className="w-3 h-3" />
            {executionMode === 'parallel_cloud' ? 'Fast Parallel (Cloud Only)' : 'Switch to Parallel Cloud'}
          </button>
        )}
      </div>

      {/* Selected Queue Order */}
      {selectedModels.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedModels.map((m, idx) => (
            <div
              key={m.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs bg-amber-500/10 border border-amber-500/30 text-[var(--mika-text)]"
            >
              <span className="font-mono text-[10px] font-bold text-amber-600 dark:text-amber-300">
                #{idx + 1}
              </span>
              {m.is_cloud ? <Cloud className="w-3 h-3 text-sky-500" /> : <Cpu className="w-3 h-3 text-emerald-500" />}
              <span className="max-w-[140px] truncate font-medium">{m.label}</span>
              <button type="button" onClick={() => moveSelected(idx, -1)} disabled={idx === 0} className="opacity-60 hover:opacity-100 disabled:opacity-20">
                <ArrowUp className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => moveSelected(idx, 1)} disabled={idx === selectedModels.length - 1} className="opacity-60 hover:opacity-100 disabled:opacity-20">
                <ArrowDown className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => toggleModel(m)} className="opacity-60 hover:text-rose-500">
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Available Model Chips */}
      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
        {allOptions.length === 0 ? (
          <span className="text-xs text-[var(--mika-text-muted)]">
            Download at least 2 local models or connect a Cloud API key to compare models.
          </span>
        ) : (
          allOptions.map((opt) => {
            const active = selectedModels.some((m) => m.id === opt.id);
            return (
              <button
                key={`${opt.provider}:${opt.id}`}
                type="button"
                onClick={() => toggleModel(opt)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                  active
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-[var(--mika-surface)] text-[var(--mika-text)] border-[var(--mika-border)] hover:border-amber-500/40'
                }`}
              >
                {opt.is_cloud ? <Cloud className="w-3 h-3" /> : <Cpu className="w-3 h-3" />}
                <span className="truncate max-w-[160px]">{opt.label}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
