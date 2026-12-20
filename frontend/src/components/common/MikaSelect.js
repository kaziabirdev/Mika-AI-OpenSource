import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search } from 'lucide-react';

export default function MikaSelect({
  value,
  onChange,
  options = [],
  groups = null,
  placeholder = 'Select…',
  disabled = false,
  className = '',
  searchable = undefined,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 220, flipUp: false });

  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);

  const normalizedGroups = useMemo(() => {
    if (Array.isArray(groups) && groups.length > 0) return groups;
    return [{ label: null, options }];
  }, [groups, options]);

  const flatOptions = useMemo(
    () => normalizedGroups.flatMap((g) => g.options || []),
    [normalizedGroups]
  );

  const showSearch = searchable !== undefined ? searchable : flatOptions.length > 12;

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedGroups;
    return normalizedGroups
      .map((g) => ({
        ...g,
        options: (g.options || []).filter(
          (o) =>
            String(o.label || '').toLowerCase().includes(q) ||
            String(o.sublabel || '').toLowerCase().includes(q) ||
            String(o.value || '').toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.options.length > 0);
  }, [normalizedGroups, query]);

  const filteredFlat = useMemo(
    () => filteredGroups.flatMap((g) => g.options || []),
    [filteredGroups]
  );

  const selectedOption = flatOptions.find((o) => o.value === value);

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < 260 && rect.top > spaceBelow;
    setCoords({
      top: flipUp ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 200) - 8)),
      width: Math.max(rect.width, 180),
      flipUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    setQuery('');
    const idx = flatOptions.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    if (showSearch) setTimeout(() => searchRef.current?.focus(), 20);

    const onOutside = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) return;
      setOpen(false);
    };
    const onScrollOrResize = (e) => {
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', onOutside);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    document.addEventListener('keydown', onKey, { capture: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('keydown', onKey, { capture: true });
    };
  }, [open, flatOptions, value, showSearch]);

  const handleSelect = (opt) => {
    if (!opt || opt.disabled) return;
    onChange?.(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (!disabled) setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(filteredFlat.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleSelect(filteredFlat[activeIndex]);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((p) => !p)}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-[#11151f] border border-slate-200 dark:border-[#2e3640] rounded-xl text-xs font-medium text-slate-900 dark:text-[#e6edf3] hover:border-[var(--mika-accent-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mika-accent-soft)] disabled:opacity-50 transition-colors cursor-pointer ${className}`}
      >
        <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-[var(--mika-text-muted)] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          onKeyDown={handleKeyDown}
          style={{
            position: 'fixed',
            top: coords.flipUp ? undefined : coords.top,
            bottom: coords.flipUp ? window.innerHeight - coords.top : undefined,
            left: coords.left,
            width: coords.width,
          }}
          className="rounded-xl border border-slate-200 dark:border-[#2e3640] bg-white dark:bg-[#161b24] shadow-2xl p-1.5 z-[140] max-h-72 flex flex-col"
        >
          {showSearch && (
            <div className="relative mb-1.5 shrink-0">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--mika-text-muted)]" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActiveIndex(0); }}
                placeholder="Filter options…"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[var(--mika-border)] bg-[var(--mika-bg)] text-[var(--mika-text)] outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div className="overflow-y-auto flex-1 space-y-1">
            {filteredGroups.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--mika-text-muted)]">
                No matching options
              </div>
            ) : (
              filteredGroups.map((g, gi) => (
                <div key={g.label || gi}>
                  {g.label && (
                    <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)]">
                      {g.label}
                    </div>
                  )}
                  {(g.options || []).map((opt) => {
                    const isSelected = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onClick={() => handleSelect(opt)}
                        style={
                          isSelected
                            ? {
                                backgroundColor: 'var(--mika-accent-soft)',
                                color: 'var(--mika-accent-text)',
                              }
                            : undefined
                        }
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'font-semibold'
                            : 'text-slate-800 dark:text-[#e6edf3] hover:bg-slate-100 dark:hover:bg-[#232a33]'
                        } ${opt.disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && <Check size={13} className="shrink-0" style={{ color: 'var(--mika-accent)' }} />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
