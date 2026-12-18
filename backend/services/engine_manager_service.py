"""Thin facade for Mika AI's 1-Click Offline Engine & Model Manager."""

from services.engine_manager.catalog import (
    ENGINE_CATALOG,
    get_catalog_entry,
    get_engine_dir,
    get_engines_base_dir,
)
from services.engine_manager.status import get_engine_status, get_engines_status
from services.engine_manager.installer import (
    cancel_engine_install,
    delete_engine_weights,
    set_installer_hooks,
    start_engine_install,
)

__all__ = [
    'ENGINE_CATALOG',
    'get_catalog_entry',
    'get_engine_dir',
    'get_engines_base_dir',
    'get_engine_status',
    'get_engines_status',
    'start_engine_install',
    'cancel_engine_install',
    'delete_engine_weights',
    'set_installer_hooks',
]
