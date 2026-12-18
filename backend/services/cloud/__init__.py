"""
Focused cloud service package for Mika AI.

Contains provider metadata/helpers, API key auto-detection, live model sync,
and resilient request/failover logic. All public symbols remain re-exported
via ``services.cloud_client`` for backwards compatibility.
"""


def _facade():
    import services.cloud_client
    return services.cloud_client
