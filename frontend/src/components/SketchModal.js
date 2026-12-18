import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { PenTool, Eraser, Undo2, Trash2, X, Sun, Moon, Check } from 'lucide-react';

const SWATCHES = [
  { id: 'black', hex: '#111827', label: 'Black' },
  { id: 'red', hex: '#ef4444', label: 'Red' },
  { id: 'blue', hex: '#3b82f6', label: 'Blue' },
  { id: 'emerald', hex: '#10b981', label: 'Emerald' },
  { id: 'amber', hex: '#f59e0b', label: 'Amber' },
  { id: 'white', hex: '#ffffff', label: 'White' }
];

const BRUSH_SIZES = [
  { id: 'thin', size: 2, label: 'Thin' },
  { id: 'medium', size: 5, label: 'Medium' },
  { id: 'thick', size: 10, label: 'Thick' }
];

export default function SketchModal({ isOpen, onClose, onAttachSketch }) {
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const historyRef = useRef([]);

  const [tool, setTool] = useState('pen'); // 'pen' | 'eraser'
  const [color, setColor] = useState('#111827');
  const [brushSize, setBrushSize] = useState(5);
  const [darkCanvas, setDarkCanvas] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  const canvasBg = darkCanvas ? '#0f172a' : '#ffffff';

  const saveSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    historyRef.current = [...historyRef.current.slice(-19), snapshot];
    setCanUndo(historyRef.current.length > 1);
  }, []);

  const initCanvas = useCallback((bgColor) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(300, Math.floor(rect.width * dpr));
    const height = Math.max(240, Math.floor(rect.height * dpr));
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);
    historyRef.current = [ctx.getImageData(0, 0, width, height)];
    setCanUndo(false);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      initCanvas(darkCanvas ? '#0f172a' : '#ffffff');
    }, 30);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const getPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    isDrawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, (brushSize * dpr) / 2, 0, Math.PI * 2);
    ctx.fillStyle = tool === 'eraser' ? canvasBg : color;
    ctx.fill();
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getPoint(e);
    const prev = lastPointRef.current || pt;
    const dpr = window.devicePixelRatio || 1;

    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = tool === 'eraser' ? canvasBg : color;
    ctx.lineWidth = brushSize * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    saveSnapshot();
  };

  const handleUndo = () => {
    if (historyRef.current.length <= 1) return;
    const nextHistory = historyRef.current.slice(0, -1);
    historyRef.current = nextHistory;
    const prevImage = nextHistory[nextHistory.length - 1];
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx && prevImage) {
      ctx.putImageData(prevImage, 0, 0);
    }
    setCanUndo(nextHistory.length > 1);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = canvasBg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    saveSnapshot();
  };

  const handleToggleCanvasTheme = () => {
    const nextDark = !darkCanvas;
    setDarkCanvas(nextDark);
    if (nextDark && color === '#111827') setColor('#ffffff');
    if (!nextDark && color === '#ffffff') setColor('#111827');
    initCanvas(nextDark ? '#0f172a' : '#ffffff');
  };

  const handleAttach = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `sketch-${Date.now()}.png`, { type: 'image/png' });
      onAttachSketch?.(file);
      onClose();
    }, 'image/png');
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="sketch-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[130] bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-label="Sketch pad"
            className="w-full max-w-2xl rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col select-none"
          >
            {/* Header & Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <PenTool size={15} />
                </div>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">Sketch Pad</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Pen / Eraser */}
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
                  <button
                    type="button"
                    onClick={() => setTool('pen')}
                    title="Pen"
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      tool === 'pen'
                        ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <PenTool size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTool('eraser')}
                    title="Eraser"
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      tool === 'eraser'
                        ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Eraser size={14} />
                  </button>
                </div>

                {/* Color Swatches */}
                <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
                  {SWATCHES.map(sw => {
                    const active = tool === 'pen' && color === sw.hex;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => {
                          setTool('pen');
                          setColor(sw.hex);
                        }}
                        title={sw.label}
                        className={`w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 transition-transform cursor-pointer ${
                          active ? 'scale-125 ring-2 ring-emerald-500 ring-offset-1 ring-offset-white dark:ring-offset-slate-800' : 'hover:scale-110'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>

                {/* Brush Sizes */}
                <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
                  {BRUSH_SIZES.map(bs => {
                    const active = brushSize === bs.size;
                    return (
                      <button
                        key={bs.id}
                        type="button"
                        onClick={() => setBrushSize(bs.size)}
                        title={`${bs.label} brush`}
                        className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                          active ? 'bg-white dark:bg-slate-700 shadow-2xs' : 'hover:bg-white/60 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        <span
                          className="rounded-full bg-slate-700 dark:bg-slate-200"
                          style={{ width: bs.size + 2, height: bs.size + 2 }}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Canvas Theme, Undo, Clear */}
                <button
                  type="button"
                  onClick={handleToggleCanvasTheme}
                  title={darkCanvas ? 'Switch to light canvas' : 'Switch to dark canvas'}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {darkCanvas ? <Sun size={15} /> : <Moon size={15} />}
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  title="Undo"
                  className={`p-1.5 rounded-lg transition-colors ${
                    canUndo
                      ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                      : 'text-slate-300 dark:text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  title="Clear canvas"
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                >
                  <Trash2 size={15} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close sketch pad"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Drawing Canvas */}
            <div className="p-3 bg-slate-100/70 dark:bg-black/30">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-[340px] rounded-xl border border-slate-200/80 dark:border-slate-700/80 shadow-inner cursor-crosshair touch-none block"
                style={{ backgroundColor: canvasBg }}
              />
            </div>

            {/* Footer */}
            <div className="px-4 py-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Draw diagrams, UI wireframes, or math equations for Mika AI to analyze.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAttach}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm cursor-pointer"
                >
                  <Check size={14} />
                  <span>Attach sketch</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
