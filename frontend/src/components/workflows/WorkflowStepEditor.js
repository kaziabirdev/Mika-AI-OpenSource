import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  Trash2,
  Bot
} from 'lucide-react';

const ROLE_OPTIONS = ['Researcher', 'Explorer', 'Analyst', 'Writer', 'Producer', 'Reviewer'];

const TOOL_OPTIONS = [
  { id: 'llm_only', label: 'LLM Reasoning Only' },
  { id: 'knowledge_graph', label: 'Knowledge Brain (GraphRAG)' },
  { id: 'python_sandbox', label: 'Python Data Sandbox' },
  { id: 'web_markdown', label: 'Web-to-Markdown (Online)' },
  { id: 'podcast_overview', label: 'AI Podcast Producer' },
  { id: 'motion_video', label: 'Motion Video Producer' },
  { id: 'meeting_notes', label: 'Meeting Notes Search' }
];

export default function WorkflowStepEditor({ steps = [], onChange }) {
  const updateStep = (idx, patch) => {
    const next = steps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange(next);
  };

  const addStep = () => {
    if (steps.length >= 8) return;
    const n = steps.length + 1;
    onChange([
      ...steps,
      {
        id: `step_${n}`,
        name: `Agent ${n}`,
        role: 'Analyst',
        tool: 'llm_only',
        prompt_template: n === 1 ? '{{input}}' : 'Build on the previous output for "{{input}}":\n\n{{prev_output}}',
        tool_args: {}
      }
    ]);
  };

  const removeStep = (idx) => {
    if (steps.length <= 1) return;
    const next = steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, id: `step_${i + 1}` }));
    onChange(next);
  };

  const moveStep = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    const copy = [...steps];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onChange(copy.map((s, i) => ({ ...s, id: `step_${i + 1}` })));
  };

  const insertToken = (idx, token) => {
    const cur = steps[idx]?.prompt_template || '';
    updateStep(idx, { prompt_template: cur ? `${cur} ${token}` : token });
  };

  return (
    <div className="space-y-2">
      {steps.map((step, idx) => (
        <React.Fragment key={`${step.id}-${idx}`}>
          <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold flex items-center justify-center">
                  {idx + 1}
                </span>
                <Bot className="w-3.5 h-3.5 text-[var(--mika-text-muted)]" />
                <input
                  type="text"
                  value={step.name || ''}
                  onChange={(e) => updateStep(idx, { name: e.target.value })}
                  placeholder={`Agent ${idx + 1} name`}
                  className="px-2 py-1 text-xs font-medium rounded-lg bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text)] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveStep(idx, -1)}
                  title="Move up"
                  className="p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] disabled:opacity-30"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === steps.length - 1}
                  onClick={() => moveStep(idx, 1)}
                  title="Move down"
                  className="p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] disabled:opacity-30"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={steps.length <= 1}
                  onClick={() => removeStep(idx)}
                  title="Remove step"
                  className="p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-rose-500 disabled:opacity-30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={step.role || 'Analyst'}
                onChange={(e) => updateStep(idx, { role: e.target.value })}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text)]"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r} value={r}>Role: {r}</option>
                ))}
              </select>
              <select
                value={step.tool || 'llm_only'}
                onChange={(e) => updateStep(idx, { tool: e.target.value })}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text)]"
              >
                {TOOL_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>

            <textarea
              rows={3}
              value={step.prompt_template || ''}
              onChange={(e) => updateStep(idx, { prompt_template: e.target.value })}
              placeholder="Prompt template..."
              className="w-full min-h-[74px] px-2.5 py-1.5 text-xs leading-relaxed rounded-lg bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text)] resize-y focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-[var(--mika-text-muted)]">Insert:</span>
              {['{{input}}', '{{prev_output}}', ...steps.slice(0, idx).map((_, i) => `{{step_${i + 1}}}`)].map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => insertToken(idx, tok)}
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
                >
                  {tok}
                </button>
              ))}
            </div>
          </div>

          {idx < steps.length - 1 && (
            <div className="flex justify-center text-[var(--mika-text-muted)]">
              <ArrowDown className="w-4 h-4" />
            </div>
          )}
        </React.Fragment>
      ))}

      {steps.length < 8 && (
        <button
          type="button"
          onClick={addStep}
          className="w-full py-1.5 rounded-xl border border-dashed border-[var(--mika-border)] text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] hover:border-indigo-500/40 inline-flex items-center justify-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Agent Step ({steps.length}/8)
        </button>
      )}
    </div>
  );
}
