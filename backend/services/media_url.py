"""Helpers for building media URLs that work on any local port."""

from flask import has_request_context, request


def build_content_url(filename):
    """Returns an absolute content URL based on the active request host.

    Falls back to a relative `/content/...` path when called outside a Flask
    request context (for example from a background worker).
    """
    if not filename:
        return ""
    path = f"/content/{filename}"
    if has_request_context():
        try:
            return f"{request.host_url.rstrip('/')}{path}"
        except Exception:
            pass
    return path
