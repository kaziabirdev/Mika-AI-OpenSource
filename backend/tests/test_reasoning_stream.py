"""Unit tests for streaming reasoning/thought tag normalization."""

import os
import sys
import unittest
from unittest.mock import MagicMock

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from services.llm.cloud_streamer import _iter_cloud_sse_tokens
from services.llm.reasoning_stream import (
    THINK_CLOSE,
    THINK_OPEN,
    ReasoningTagNormalizer,
    normalize_reasoning_tags,
)


class TestReasoningStream(unittest.TestCase):
    def test_openai_reasoning_content_wrapped(self):
        lines = [
            b'data: {"choices":[{"delta":{"reasoning_content":"Step 1. "}}]}',
            b'data: {"choices":[{"delta":{"reasoning_content":"Step 2."}}]}',
            b'data: {"choices":[{"delta":{"content":"Final answer."}}]}',
            b'data: [DONE]',
        ]
        res = MagicMock()
        res.iter_lines.return_value = lines
        out = ''.join(_iter_cloud_sse_tokens(res, 'openai', 'OpenAI', lambda: False))
        self.assertEqual(out, f'{THINK_OPEN}Step 1. Step 2.{THINK_CLOSE}Final answer.')

    def test_gemini_thought_part_wrapped(self):
        lines = [
            b'data: {"candidates":[{"content":{"parts":[{"text":"Thinking...","thought":true}]}}]}',
            b'data: {"candidates":[{"content":{"parts":[{"text":"Hello!"}]}}]}',
        ]
        res = MagicMock()
        res.iter_lines.return_value = lines
        out = ''.join(_iter_cloud_sse_tokens(res, 'gemini', 'Google Gemini', lambda: False))
        self.assertEqual(out, f'{THINK_OPEN}Thinking...{THINK_CLOSE}Hello!')

    def test_chunk_split_thought_and_gemma4_channel_tags(self):
        norm = ReasoningTagNormalizer()
        chunks = ['<tho', 'ught>abc</thou', 'ght> ', '<|chan', 'nel>thoughtxyz<chan', 'nel|>done']
        out = ''.join(norm.feed(c) for c in chunks) + norm.flush()
        self.assertEqual(out, f'{THINK_OPEN}abc{THINK_CLOSE} {THINK_OPEN}xyz{THINK_CLOSE}done')

    def test_standard_response_unchanged(self):
        text = 'Regular markdown with 3 < 5 and `code`.'
        self.assertEqual(normalize_reasoning_tags(text), text)
        norm = ReasoningTagNormalizer()
        self.assertEqual(norm.feed(text) + norm.flush(), text)


if __name__ == '__main__':
    unittest.main()
