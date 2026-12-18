"""Streaming reasoning/thought tag normalization for Cloud & Local LLM streams."""

from typing import List, Tuple

THINK_OPEN = '<' + 'think' + '>'
THINK_CLOSE = '</' + 'think' + '>'

_TAG_REPLACEMENTS: Tuple[Tuple[str, str], ...] = (
    ('<|channel>thought', THINK_OPEN),
    ('<channel|>', THINK_CLOSE),
    ('<|thought|>', THINK_OPEN),
    ('<|end_thought|>', THINK_CLOSE),
    ('<thought>', THINK_OPEN),
    ('</thought>', THINK_CLOSE),
)
_MAX_TAG_LEN = max(len(src) for src, _ in _TAG_REPLACEMENTS)


def normalize_reasoning_tags(text: str) -> str:
    """Normalize provider/model-specific thought tags into <think>...</think>."""
    out = str(text or '')
    for src, dst in _TAG_REPLACEMENTS:
        out = out.replace(src, dst)
    return out


class CloudReasoningWrapper:
    """Wraps flagged cloud reasoning deltas in <think>...</think> cleanly."""

    def __init__(self) -> None:
        self.in_reasoning = False

    def feed(self, text: str, is_reasoning: bool = False) -> str:
        if not text:
            return ''
        out: List[str] = []
        if is_reasoning and not self.in_reasoning:
            out.append(THINK_OPEN)
            self.in_reasoning = True
        elif not is_reasoning and self.in_reasoning:
            out.append(THINK_CLOSE)
            self.in_reasoning = False
        out.append(text)
        return ''.join(out)

    def close(self) -> str:
        if self.in_reasoning:
            self.in_reasoning = False
            return THINK_CLOSE
        return ''


class ReasoningTagNormalizer:
    """Streaming normalizer that buffers partial '<' tag prefixes across chunks."""

    def __init__(self) -> None:
        self._buf = ''

    def feed(self, chunk: str) -> str:
        if not chunk:
            return ''
        self._buf += chunk
        for src, dst in _TAG_REPLACEMENTS:
            self._buf = self._buf.replace(src, dst)

        last_lt = self._buf.rfind('<')
        if last_lt != -1 and (len(self._buf) - last_lt) < _MAX_TAG_LEN:
            tail = self._buf[last_lt:]
            if any(src.startswith(tail) for src, _ in _TAG_REPLACEMENTS):
                emit = self._buf[:last_lt]
                self._buf = tail
                return emit

        emit = self._buf
        self._buf = ''
        return emit

    def flush(self) -> str:
        rem = normalize_reasoning_tags(self._buf)
        self._buf = ''
        return rem
