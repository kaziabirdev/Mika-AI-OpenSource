import React, { useState } from 'react';
import { FlaskConical, Plus, Trash2, Save, X, ListChecks } from 'lucide-react';

const ASSERTION_TYPES = [
  { type: 'contains', label: 'Contains', placeholder: 'expected text' },
  { type: 'not_contains', label: 'Not contains', placeholder: 'forbidden text' },
  { type: 'regex', label: 'Regex', placeholder: '\\d{2}:\\d{2}' },
  { type: 'is_json', label: 'Is JSON', noValue: true },
  { type: 'json_keys', label: 'JSON keys', placeholder: 'name, version' },
  { type: 'max_words', label: 'Max words', placeholder: '120' },
  { type: 'max_latency_ms', label: 'Max latency', placeholder: '5000' }
];

const TYPE_META = Object.fromEntries(ASSERTION_TYPES.map((t) => [t.type, t]));
const MAX_CASES = 25;

const newCase = (n) => ({
  id: `case_${n}`,
  name: `Case ${n}`,
  prompt: '',
  assertions: [{ type: 'contains', value: '' }]
});

const fromSuite = (suite) => ({
  id: suite?.id || '',
  name: suite?.name || '',
  description: suite?.description || '',
  system_prompt: suite?.system_prompt || '',
  cases: (suite?.cases || []).length
    ? (suite.cases || []).map((c) => ({
        id: c.id || '',
        name: c.name || '',
        prompt: c.prompt || '',
        assertions: (c.assertions || []).map((a) => ({ type: a.type, value: a.value ?? null }))
      }))
    : [newCase(1)]
});

const displayValue = (assertion) => {
  if (assertion.type === 'json_keys') {
    return Array.isArray(assertion.value) ? assertion.value.join(', ') : String(assertion.value || '');
  }
  return assertion.value == null ? '' : String(assertion.value);
};

const chipClass = (active) =>
  `inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors cursor-pointer ${
    active
      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/40'
      : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border-[var(--mika-border)] hover:border-violet-500/40'
  }`;

const fieldClass =
  'w-full px-2.5 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-violet-500';

export default function EvalSuiteEditor({ suite = null, onSave, onCancel }) {
  const [form, setForm] = useState(() => fromSuite(suite));
  const [error, setError] = useState('');

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const updateCase = (index, patch) =>
    setForm((prev) => ({
      ...prev,
      cases: prev.cases.map((c, i) => (i === index ? { ...c, ...patch } : c))
    }));

  const addCase = () =>
    setForm((prev) =>
      prev.cases.length >= MAX_CASES
        ? prev
        : { ...prev, cases: [...prev.cases, newCase(prev.cases.length + 1)] }
    );

  const removeCase = (index) =>
    setForm((prev) => ({ ...prev, cases: prev.cases.filter((_, i) => i !== index) }));

  const addAssertion = (caseIndex, type) =>
    setForm((prev) => ({
      ...prev,
      cases: prev.cases.map((c, i) =>
        i === caseIndex
          ? {
              ...c,
              assertions: [
                ...c.assertions,
                { type, value: type === 'is_json' ? null : type === 'json_keys' ? [] : '' }
              ]
            }
          : c
      )
    }));

  const updateAssertion = (caseIndex, assertionIndex, value) =>
    setForm((prev) => ({
      ...prev,
      cases: prev.cases.map((c, i) =>
        i === caseIndex
          ? {
              ...c,
              assertions: c.assertions.map((a, j) =>
                j === assertionIndex ? { ...a, value } : a
              )
            }
          : c
      )
    }));

  const removeAssertion = (caseIndex, assertionIndex) =>
    setForm((prev) => ({
      ...prev,
      cases: prev.cases.map((c, i) =>
        i === caseIndex
          ? { ...c, assertions: c.assertions.filter((_, j) => j !== assertionIndex) }
          : c
      )
    }));

  const handleSave = () => {
    if (!form.name.trim()) return setError('Give the suite a name.');
    if (!form.cases.length) return setError('Add at least one test case.');
    for (let i = 0; i < form.cases.length; i += 1) {
      const c = form.cases[i];
      if (!c.prompt.trim()) return setError(`Case ${i + 1} needs a prompt.`);
      if (!c.assertions.length) return setError(`Case ${i + 1} needs at least one assertion.`);
      for (const a of c.assertions) {
        const meta = TYPE_META[a.type];
        if (!meta?.noValue && !String(displayValue(a)).trim()) {
          return setError(`Case ${i + 1}: ${meta?.label || a.type} needs a value.`);
        }
      }
    }
    setError('');
    const payload = {
      id: form.id.trim() || `custom_${Date.now().toString(36)}`,
      name: form.name.trim(),
      description: form.description.trim(),
      system_prompt: form.system_prompt.trim(),
      cases: form.cases.map((c, i) => ({
        id: c.id.trim() || `case_${i + 1}`,
        name: c.name.trim() || `Case ${i + 1}`,
        prompt: c.prompt.trim(),
        assertions: c.assertions.map((a) => ({
          type: a.type,
          value:
            a.type === 'is_json'
              ? null
              : a.type === 'json_keys'
              ? String(displayValue(a))
                  .split(',')
                  .map((k) => k.trim())
                  .filter(Boolean)
              : displayValue(a)
        }))
      }))
    };
    onSave?.(payload);
  };

  return (
    <div className="mt-3 rounded-2xl border border-violet-500/30 bg-violet-500/[0.04] p-3.5">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-7 h-7 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
          <FlaskConical className="w-3.5 h-3.5" />
        </div>
        <div>
          <h4 className="text-xs font-semibold text-[var(--mika-text)]">Custom Suite Builder</h4>
          <p className="text-[11px] text-[var(--mika-text-muted)]">
            Up to {MAX_CASES} cases · deterministic assertion grading
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
        <input
          className={fieldClass}
          value={form.name}
          onChange={(e) => setField('name', e.target.value)}
          placeholder="Suite name"
        />
        <input
          className={fieldClass}
          value={form.description}
          onChange={(e) => setField('description', e.target.value)}
          placeholder="Short description"
        />
      </div>
      <input
        className={`${fieldClass} mb-3`}
        value={form.system_prompt}
        onChange={(e) => setField('system_prompt', e.target.value)}
        placeholder="Shared system prompt (optional)"
      />

      <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1 composer-scrollbar">
        {form.cases.map((testCase, caseIndex) => (
          <div
            key={caseIndex}
            className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-2.5 space-y-2"
          >
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-violet-600 dark:text-violet-300">
                #{caseIndex + 1}
              </span>
              <input
                className={fieldClass}
                value={testCase.name}
                onChange={(e) => updateCase(caseIndex, { name: e.target.value })}
                placeholder="Case name"
              />
              <button
                type="button"
                onClick={() => removeCase(caseIndex)}
                disabled={form.cases.length <= 1}
                title="Remove case"
                className="p-1.5 text-[var(--mika-text-muted)] hover:text-rose-500 disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              rows={2}
              className={`${fieldClass} resize-y`}
              value={testCase.prompt}
              onChange={(e) => updateCase(caseIndex, { prompt: e.target.value })}
              placeholder="Prompt sent to every model in the matrix..."
            />
            <div className="space-y-1.5">
              {testCase.assertions.map((assertion, aIndex) => {
                const meta = TYPE_META[assertion.type] || { label: assertion.type };
                return (
                  <div key={aIndex} className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/25">
                      <ListChecks className="w-2.5 h-2.5" />
                      {meta.label}
                    </span>
                    {!meta.noValue && (
                      <input
                        className={`${fieldClass} flex-1 min-w-[120px] py-1`}
                        value={displayValue(assertion)}
                        onChange={(e) => updateAssertion(caseIndex, aIndex, e.target.value)}
                        placeholder={meta.placeholder || 'value'}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeAssertion(caseIndex, aIndex)}
                      title="Remove assertion"
                      className="p-1 text-[var(--mika-text-muted)] hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <span className="text-[10px] text-[var(--mika-text-muted)] mr-0.5">Add:</span>
                {ASSERTION_TYPES.map((meta) => (
                  <button
                    key={meta.type}
                    type="button"
                    onClick={() => addAssertion(caseIndex, meta.type)}
                    className={chipClass(false)}
                  >
                    <Plus className="w-2.5 h-2.5" />
                    {meta.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {error && <p className="mt-2 text-[11px] text-rose-500">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
        <button
          type="button"
          onClick={addCase}
          disabled={form.cases.length >= MAX_CASES}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-violet-500/40 disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-3 h-3" /> Add case
        </button>
        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 rounded-xl text-[11px] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-medium bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
          >
            <Save className="w-3 h-3" /> Save suite
          </button>
        </div>
      </div>
    </div>
  );
}
