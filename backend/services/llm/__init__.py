"""
Focused LLM service package for Mika AI.

Contains local GGUF runtime management, cloud provider streaming, and
web-search/grounding helpers. All public symbols remain re-exported via
``services.llm_service`` for backwards compatibility.
"""


def _facade():
    import services.llm_service
    return services.llm_service
