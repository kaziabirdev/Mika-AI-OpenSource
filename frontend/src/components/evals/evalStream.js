import { API_BASE_URL } from '../../utils/apiConfig';

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

export const summarizeEvalResults = (results) => {
  const cells = results.filter((r) => r.status !== 'skipped').flatMap((r) => r.cases || []);
  return {
    overall_pass_rate: cells.length ? cells.filter((c) => c.passed).length / cells.length : 0,
    avg_score: mean(cells.map((c) => Number(c.score) || 0)),
    avg_latency_ms: mean(cells.map((c) => Number(c.elapsed_ms) || 0)),
    avg_tokens_per_sec: mean(cells.map((c) => Number(c.tokens_per_sec) || 0))
  };
};

/** POST a run request and dispatch every parsed SSE event to onEvent. */
export async function streamEvalRun(payload, onEvent) {
  const res = await fetch(`${API_BASE_URL}/api/evals/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `Evaluation failed (${res.status})`);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error('Streaming is not supported by this browser.');

  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const chunk of parts) {
      const line = chunk.trim();
      if (!line.startsWith('data:')) continue;
      let event;
      try {
        event = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      onEvent(event);
    }
  }
}
