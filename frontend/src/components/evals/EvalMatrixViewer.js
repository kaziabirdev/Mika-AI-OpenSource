import React, { useMemo, useState } from 'react';
import {
  Grid3X3,
  Download,
  FileSpreadsheet,
  MessageSquareText,
  Check,
  X,
  Clock3,
  Gauge,
  Trophy
} from 'lucide-react';

const pct = (value) => `${Math.round((Number(value) || 0) * 100)}%`;
const num = (value, digits = 2) => Number(value || 0).toFixed(digits);

const cellState = (result, caseIndex) => {
  if (!result) return 'pending';
  if (result.status === 'skipped') return 'skipped';
  if (result.status === 'error') return 'error';
  const cell = (result.cases || [])[caseIndex];
  if (!cell) return 'cancelled';
  return cell.passed ? 'pass' : 'fail';
};

const CELL_STYLES = {
  pass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25',
  fail: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35 hover:bg-rose-500/25',
  skipped: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  error: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  cancelled: 'bg-slate-500/10 text-slate-500 border-[var(--mika-border)]',
  pending: 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border-[var(--mika-border)]'
};

const download = (filename, content, mime) => {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const escapeCsv = (value) => {
  const text = String(value ?? '').replace(/\r?\n/g, ' ');
  return `"${text.replace(/"/g, '""')}"`;
};

export default function EvalMatrixViewer({ run, isLive = false, onSendToChat }) {
  const [selected, setSelected] = useState(null);

  const models = run?.models || [];
  const rawResults = run?.results;
  const results = useMemo(() => rawResults || [], [rawResults]);
  const cases = useMemo(
    () => (results.find((r) => (r.cases || []).length)?.cases || []).map((c, i) => ({
      id: c.case_id || `case_${i + 1}`,
      name: c.case_name || c.case_id || `Case ${i + 1}`,
      prompt: c.prompt || ''
    })),
    [results]
  );

  const summary = run?.summary || {};
  const leaderboard = (run?.leaderboard || []).length
    ? run.leaderboard
    : results
        .filter((r) => r.status === 'done')
        .map((r) => ({
          rank: 0,
          model_id: r.model_id,
          label: r.label,
          ...r
        }))
        .sort((a, b) => (b.pass_rate || 0) - (a.pass_rate || 0) || (b.avg_score || 0) - (a.avg_score || 0))
        .map((e, i) => ({ ...e, rank: i + 1 }));

  const resultFor = (modelIndex) =>
    results.find((r) => r.index === modelIndex) || results[modelIndex] || null;
  const selectedResult = selected ? resultFor(selected.modelIndex) : null;
  const selectedCase = selectedResult && selected ? (selectedResult.cases || [])[selected.caseIndex] : null;

  const handleExportJson = () =>
    download(`eval-matrix-${run?.id || 'run'}.json`, JSON.stringify(run, null, 2), 'application/json');

  const handleExportCsv = () => {
    const header = ['Case', 'Model', 'Status', 'Passed', 'Score', 'Assertions', 'Latency (ms)', 'Tokens/s'];
    const lines = [header.map(escapeCsv).join(',')];
    cases.forEach((testCase, caseIndex) => {
      models.forEach((model, modelIndex) => {
        const result = resultFor(modelIndex);
        const cell = (result?.cases || [])[caseIndex];
        lines.push([
          testCase.name,
          model.label || model.id,
          result?.status || 'pending',
          cell ? (cell.passed ? 'PASS' : 'FAIL') : '-',
          cell ? num(cell.score) : '',
          cell ? `${cell.passed_count ?? 0}/${cell.total_count ?? 0}` : '',
          cell ? cell.elapsed_ms : '',
          cell ? cell.tokens_per_sec : ''
        ].map(escapeCsv).join(','));
      });
    });
    download(`eval-matrix-${run?.id || 'run'}.csv`, lines.join('\n'), 'text/csv;charset=utf-8');
  };

  const handleSendReport = () => {
    const lines = [
      `**Evaluation: ${run?.suite_name || 'Eval Suite'}**${isLive ? ' (live)' : ''}`,
      '',
      `Pass Rate: ${pct(summary.overall_pass_rate)}  |  Avg Score: ${num(summary.avg_score)}  |  Avg Latency: ${num(summary.avg_latency_ms, 0)} ms  |  Tokens/s: ${num(summary.avg_tokens_per_sec)}`,
      '',
      '**Leaderboard**',
      '| Rank | Model | Pass Rate | Avg Score | Avg ms | tok/s |',
      '| --- | --- | --- | --- | --- | --- |',
      ...leaderboard.map((e) =>
        `| ${e.rank} | ${e.label || e.model_id} | ${pct(e.pass_rate)} | ${num(e.avg_score)} | ${num(e.avg_latency_ms, 0)} | ${num(e.avg_tokens_per_sec)} |`
      ),
      '',
      '**Cases × Models**',
      '| Case | ' + models.map((m) => m.label || m.id).join(' | ') + ' |',
      '| --- | ' + models.map(() => '---').join(' | ') + ' |',
      ...cases.map((c, i) =>
        `| ${c.name} | ` +
        models.map((_m, mi) => {
          const state = cellState(resultFor(mi), i);
          return state === 'pass' ? '✅' : state === 'fail' ? '❌' : '—';
        }).join(' | ') + ' |'
      )
    ];
    onSendToChat?.(lines.join('\n'));
  };

  if (!run) return null;

  const cards = [
    { label: 'Pass Rate', value: pct(summary.overall_pass_rate), icon: Check, tint: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Avg Score', value: num(summary.avg_score), icon: Trophy, tint: 'text-violet-600 dark:text-violet-400' },
    { label: 'Avg ms', value: num(summary.avg_latency_ms, 0), icon: Clock3, tint: 'text-sky-600 dark:text-sky-400' },
    { label: 'tok/s', value: num(summary.avg_tokens_per_sec), icon: Gauge, tint: 'text-amber-600 dark:text-amber-400' }
  ];

  return (
    <div className="mt-4 rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface-2)]/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Grid3X3 className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-[var(--mika-text)]">Eval Suite Matrix</h4>
            <p className="text-[11px] text-[var(--mika-text-muted)]">
              {run.suite_name || 'Evaluation run'} · {cases.length} cases × {models.length} models
              {isLive ? ' · streaming live' : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-sky-500/40 cursor-pointer"
          >
            <Download className="w-3 h-3" /> Export JSON
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-sky-500/40 cursor-pointer"
          >
            <FileSpreadsheet className="w-3 h-3" /> Export CSV
          </button>
          {onSendToChat && (
            <button
              type="button"
              onClick={handleSendReport}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
            >
              <MessageSquareText className="w-3 h-3" /> Send Report to Chat
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-2.5"
          >
            <div className="flex items-center gap-1.5 text-[10px] text-[var(--mika-text-muted)]">
              <card.icon className={`w-3 h-3 ${card.tint}`} />
              {card.label}
            </div>
            <div className="mt-0.5 text-lg font-semibold text-[var(--mika-text)]">{card.value}</div>
          </div>
        ))}
      </div>

      {leaderboard.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {leaderboard.map((entry) => (
            <span
              key={`${entry.rank}-${entry.model_id}`}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] border border-[var(--mika-border)] bg-[var(--mika-surface)] text-[var(--mika-text)]"
            >
              <Trophy className="w-2.5 h-2.5 text-amber-500" />
              <span className="font-bold">#{entry.rank}</span>
              <span className="max-w-[110px] truncate">{entry.label || entry.model_id}</span>
              <span className="text-emerald-600 dark:text-emerald-400">{pct(entry.pass_rate)}</span>
            </span>
          ))}
        </div>
      )}

      {cases.length > 0 && (
        <div className="overflow-x-auto composer-scrollbar">
          <table className="w-full min-w-[440px] border-separate border-spacing-1 text-[11px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-[var(--mika-surface-2)] text-left px-2 py-1 text-[10px] font-medium text-[var(--mika-text-muted)]">
                  Case \ Model
                </th>
                {models.map((m, mi) => (
                  <th key={`${m.id}-${mi}`} className="px-2 py-1 text-center text-[10px] font-medium text-[var(--mika-text)] truncate max-w-[150px]">
                    {m.label || m.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cases.map((testCase, caseIndex) => (
                <tr key={testCase.id || caseIndex}>
                  <td className="sticky left-0 z-10 bg-[var(--mika-surface-2)] px-2 py-1 text-[var(--mika-text)] truncate max-w-[170px]">
                    {testCase.name}
                  </td>
                  {models.map((model, modelIndex) => {
                    const state = cellState(resultFor(modelIndex), caseIndex);
                    const isSelected =
                      selected?.modelIndex === modelIndex && selected?.caseIndex === caseIndex;
                    return (
                      <td key={`${model.id}-${modelIndex}`} className="text-center p-0">
                        <button
                          type="button"
                          onClick={() => setSelected({ modelIndex, caseIndex })}
                          title="Inspect output and assertions"
                          className={`w-full px-2 py-1.5 rounded-lg border font-semibold cursor-pointer transition-colors ${CELL_STYLES[state]} ${
                            isSelected ? 'ring-2 ring-sky-500/60' : ''
                          }`}
                        >
                          {state === 'pass' ? 'PASS' : state === 'fail' ? 'FAIL' : state === 'skipped' ? 'SKIP' : '—'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="mt-2 rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-2.5">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-semibold text-[var(--mika-text)]">
              {cases[selected.caseIndex]?.name} · {resultFor(selected.modelIndex)?.label || models[selected.modelIndex]?.id}
            </span>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="p-0.5 text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          {selectedResult?.status === 'skipped' ? (
            <p className="text-[11px] text-amber-600 dark:text-amber-300">{selectedResult.error}</p>
          ) : !selectedCase ? (
            <p className="text-[11px] text-[var(--mika-text-muted)]">No output recorded for this cell.</p>
          ) : (
            <>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[10px] leading-relaxed p-2 rounded-lg bg-[var(--mika-surface-2)] text-[var(--mika-text)] composer-scrollbar">
                {selectedCase.output || '(empty output)'}
              </pre>
              <div className="mt-1.5 space-y-1">
                {(selectedCase.details || []).map((detail, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-[10px]">
                    {detail.passed ? (
                      <Check className="w-3 h-3 shrink-0 mt-0.5 text-emerald-500" />
                    ) : (
                      <X className="w-3 h-3 shrink-0 mt-0.5 text-rose-500" />
                    )}
                    <span className="font-mono text-[var(--mika-text)]">{detail.type}</span>
                    <span className="text-[var(--mika-text-muted)]">{detail.reason}</span>
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] text-[var(--mika-text-muted)]">
                {selectedCase.elapsed_ms} ms · {selectedCase.tokens_per_sec} tok/s · score {num(selectedCase.score)}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
