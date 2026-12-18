import React from 'react';

export const getModelLettermarkAvatar = (modelName) => {
  const name = String(modelName || '').toLowerCase();

  let initials = 'AI';
  let gradient = 'linear-gradient(135deg, #6366f1, #4f46e5)';
  let shadow = '0 2px 8px rgba(99, 102, 241, 0.25)';
  let fontSize = 'text-sm font-black';

  if (name.includes('flux')) {
    initials = 'F';
    gradient = 'linear-gradient(135deg, #18181b, #09090b)';
    shadow = '0 2px 8px rgba(0, 0, 0, 0.4)';
    fontSize = 'text-base font-black tracking-wider';
  } else if (name.includes('stable') || name.includes('sd-') || name.includes('sdxl') || name.includes('diffusion')) {
    initials = 'SD';
    gradient = 'linear-gradient(135deg, #8b5cf6, #6d28d9)';
    shadow = '0 2px 8px rgba(109, 40, 217, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('ideogram')) {
    initials = 'ID';
    gradient = 'linear-gradient(135deg, #f97316, #ea580c)';
    shadow = '0 2px 8px rgba(234, 88, 12, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('qwen')) {
    initials = 'QW';
    gradient = 'linear-gradient(135deg, #0284c7, #2563eb)';
    shadow = '0 2px 8px rgba(37, 99, 235, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('hunyuan')) {
    initials = 'HY';
    gradient = 'linear-gradient(135deg, #0d9488, #0f766e)';
    shadow = '0 2px 8px rgba(13, 148, 136, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('sana')) {
    initials = 'SN';
    gradient = 'linear-gradient(135deg, #ef4444, #dc2626)';
    shadow = '0 2px 8px rgba(220, 38, 38, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('glm')) {
    initials = 'GLM';
    gradient = 'linear-gradient(135deg, #4f46e5, #4338ca)';
    shadow = '0 2px 8px rgba(79, 70, 229, 0.3)';
    fontSize = 'text-[11px] font-black tracking-tighter';
  } else if (name.includes('z-image') || name.includes('turbo')) {
    initials = 'ZI';
    gradient = 'linear-gradient(135deg, #10b981, #059669)';
    shadow = '0 2px 8px rgba(16, 185, 129, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('ming')) {
    initials = 'MI';
    gradient = 'linear-gradient(135deg, #f59e0b, #d97706)';
    shadow = '0 2px 8px rgba(245, 158, 11, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('noobai') || name.includes('anime')) {
    initials = 'NA';
    gradient = 'linear-gradient(135deg, #ec4899, #db2777)';
    shadow = '0 2px 8px rgba(236, 72, 153, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  } else if (name.includes('custom') || name.includes('checkpoint') || name.includes('local')) {
    initials = 'CU';
    gradient = 'linear-gradient(135deg, #64748b, #475569)';
    shadow = '0 2px 8px rgba(71, 85, 105, 0.3)';
    fontSize = 'text-sm font-black tracking-tight';
  }

  return (
    <div 
      style={{
        background: gradient,
        boxShadow: shadow,
        border: '1px solid rgba(255, 255, 255, 0.22)',
        minWidth: '40px',
        minHeight: '40px',
        boxSizing: 'border-box'
      }}
      className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white shrink-0 select-none ${fontSize}`}
    >
      {initials}
    </div>
  );
};

export const getModelAvatar = getModelLettermarkAvatar;
