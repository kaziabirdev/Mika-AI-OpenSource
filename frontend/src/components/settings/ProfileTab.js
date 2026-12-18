import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Camera,
  Trash2,
  Brain,
  Sparkles,
  Image as ImageIcon,
  MessageSquare,
  ShieldCheck,
  Check,
  Lock,
  Zap,
  Info,
  User
} from 'lucide-react';

export default function ProfileTab({
  t,
  userName = '',
  setUserName,
  userAvatar = null,
  setUserAvatar,
  profileInputRef: externalInputRef,
  handleProfileUpload: externalUploadHandler,
  triggerToast
}) {
  const localInputRef = useRef(null);
  const inputRef = externalInputRef || localInputRef;

  // AI Memory & Custom Instructions states
  const [userContext, setUserContext] = useState(() => {
    try {
      return localStorage.getItem('mika_user_context') || '';
    } catch {
      return '';
    }
  });

  const [responseStyle, setResponseStyle] = useState(() => {
    try {
      return localStorage.getItem('mika_response_style') || '';
    } catch {
      return '';
    }
  });

  const [savedBadge, setSavedBadge] = useState(false);
  const saveTimeoutRef = useRef(null);

  // Trigger feedback pill when memory updates
  const showSavedIndicator = () => {
    setSavedBadge(true);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      setSavedBadge(false);
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, []);

  // Handle Interactive Avatar Upload
  const handleAvatarChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      if (triggerToast) triggerToast('Please select a valid image file', 'error');
      return;
    }

    // Limit avatar size to ~5MB to avoid localStorage quota overflow
    if (file.size > 5 * 1024 * 1024) {
      if (triggerToast) triggerToast('Image too large. Please select a photo under 5MB.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const base64Data = uploadEvent.target.result;
      try {
        localStorage.setItem('mika_user_avatar', base64Data);
        localStorage.setItem('mika_avatar', base64Data);
        window.dispatchEvent(new Event('avatarChanged'));
      } catch (err) {
        console.warn('Could not cache avatar in localStorage:', err);
      }

      if (setUserAvatar) {
        setUserAvatar(base64Data);
      }
      if (triggerToast) {
        triggerToast('Profile photo updated successfully', 'success', 'check_circle', 'text-emerald-400');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Handle Remove Avatar
  const handleRemoveAvatar = () => {
    try {
      localStorage.removeItem('mika_user_avatar');
      localStorage.removeItem('mika_avatar');
      window.dispatchEvent(new Event('avatarChanged'));
    } catch (err) {}

    if (setUserAvatar) {
      setUserAvatar(null);
    }
    if (triggerToast) {
      triggerToast('Profile photo removed', 'info', 'delete', 'text-gray-400');
    }
  };

  // Quick prompt context suggestion tags
  const contextSuggestions = [
    'Software Engineer',
    'Data Scientist',
    'Designer',
    'Student & Researcher'
  ];

  const styleSuggestions = [
    'Concise & Direct',
    'Step-by-Step with Code',
    'Friendly & In-Depth',
    'Bullet-point summaries'
  ];

  const handleApplyContextSuggestion = (snippet) => {
    const updated = userContext ? `${userContext.trim()} • ${snippet}` : snippet;
    setUserContext(updated);
    try {
      localStorage.setItem('mika_user_context', updated);
    } catch {}
    showSavedIndicator();
  };

  const handleApplyStyleSuggestion = (snippet) => {
    const updated = responseStyle ? `${responseStyle.trim()} • ${snippet}` : snippet;
    setResponseStyle(updated);
    try {
      localStorage.setItem('mika_response_style', updated);
    } catch {}
    showSavedIndicator();
  };

  // Compute Gamified Usage Stats from localStorage
  const usageStats = useMemo(() => {
    let promptCount = 0;
    let imageCount = 0;
    try {
      const chatsRaw = localStorage.getItem('mika_chats');
      if (chatsRaw) {
        const parsed = JSON.parse(chatsRaw);
        if (Array.isArray(parsed)) {
          parsed.forEach(c => {
            if (Array.isArray(c.messages)) {
              c.messages.forEach(m => {
                if (m.role === 'user' || m.sender === 'user') {
                  promptCount++;
                }
                if (m.mediaType === 'image' || m.mediaUrl || m.image) {
                  imageCount++;
                }
              });
            }
          });
        }
      }
    } catch {}

    return {
      promptsSent: promptCount,
      imagesGenerated: imageCount,
      privacyScore: '100% Local'
    };
  }, []);

  return (
    <div className="space-y-7 text-sm max-w-2xl">
      {/* ================================================================= */}
      {/* 1. INTERACTIVE AVATAR & DISPLAY NAME                              */}
      {/* ================================================================= */}
      <div className="p-5 bg-gray-50/80 dark:bg-[#161b22] border border-gray-200/80 dark:border-[#2a3038] rounded-2xl flex flex-col sm:flex-row items-start sm:items-center gap-5 shadow-xs">
        {/* Interactive Avatar Container */}
        <div className="flex flex-col items-center sm:items-start gap-2 shrink-0">
          <div
            onClick={() => inputRef?.current?.click()}
            className="w-20 h-20 sm:w-22 sm:h-22 rounded-full relative group cursor-pointer overflow-hidden border-2 border-emerald-500/40 dark:border-emerald-500/50 shadow-md transition-all duration-200 hover:scale-[1.03] hover:border-emerald-500 hover:shadow-emerald-500/10"
            title="Click to upload profile photo"
          >
            {userAvatar ? (
              <img
                src={userAvatar}
                className="w-full h-full object-cover"
                alt={userName || "User Avatar"}
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-tr from-emerald-600 via-teal-500 to-emerald-400 text-white font-bold text-3xl flex items-center justify-center select-none">
                {userName ? userName.charAt(0).toUpperCase() : <User size={32} />}
              </div>
            )}

            {/* Dark Hover Overlay with Camera Icon */}
            <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center text-white gap-1 backdrop-blur-2xs select-none">
              <Camera size={20} className="stroke-[2.2]" />
              <span className="text-[10px] font-semibold tracking-wide uppercase">Change</span>
            </div>
          </div>

          {/* Hidden File Input */}
          <input
            type="file"
            ref={inputRef}
            onChange={handleAvatarChange}
            accept="image/*"
            className="hidden"
          />

          {/* Optional "Remove photo" button if photo is set */}
          {userAvatar && (
            <button
              type="button"
              onClick={handleRemoveAvatar}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300 transition-colors cursor-pointer select-none"
            >
              <Trash2 size={11} />
              <span>Remove photo</span>
            </button>
          )}
        </div>

        {/* Display Name Input */}
        <div className="flex-1 w-full min-w-0">
          <label className="block text-xs font-bold text-gray-600 dark:text-[#8b949e] uppercase tracking-wider mb-1.5">
            {t ? t('settings.profile.display_name', 'Display Name') : 'Display Name'}
          </label>
          <div className="relative">
            <input
              type="text"
              value={userName || ''}
              onChange={(e) => {
                const val = e.target.value;
                if (setUserName) {
                  setUserName(val);
                  try {
                    localStorage.setItem('mika_username', val);
                  } catch {}
                }
              }}
              placeholder="e.g. Abir"
              className="w-full sm:w-72 px-3.5 py-2.5 bg-white dark:bg-[#0f1419] border border-gray-200 dark:border-[#2a3038] rounded-xl text-sm font-medium text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-[#6e7681] outline-none transition-all focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 shadow-2xs"
            />
          </div>
          <p className="text-xs text-gray-500 dark:text-[#8b949e] mt-1.5 leading-relaxed">
            This name appears in your chat messages, sidebar profile, and greetings.
          </p>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. AI MEMORY & CUSTOM INSTRUCTIONS                                */}
      {/* ================================================================= */}
      <div className="space-y-4 pt-1">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Brain size={16} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <span>AI Memory & Instructions</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-700/60 uppercase tracking-wider">
                  Persistent
                </span>
              </h3>
            </div>
          </div>

          {savedBadge && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium animate-fadeIn">
              <Check size={12} className="stroke-[2.5]" />
              <span>Saved to local memory</span>
            </span>
          )}
        </div>

        <p className="text-xs text-gray-500 dark:text-[#8b949e] leading-relaxed">
          Customize Mika's memory and persona. These instructions are automatically injected into the system prompt for every local and cloud conversation.
        </p>

        {/* Field 1: User Context */}
        <div className="p-4 bg-gray-50/70 dark:bg-[#161b22] border border-gray-200/80 dark:border-[#2a3038] rounded-2xl space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-gray-800 dark:text-gray-200">
              What would you like Mika to know about you?
            </label>
            <span className="text-[11px] text-gray-400 dark:text-gray-500 font-mono">
              {userContext.length}/1000
            </span>
          </div>

          <textarea
            rows={3}
            value={userContext}
            maxLength={1000}
            onChange={(e) => {
              const val = e.target.value;
              setUserContext(val);
              try {
                localStorage.setItem('mika_user_context', val);
              } catch {}
              showSavedIndicator();
            }}
            placeholder="e.g. I am a software engineer working with Python, FastAPI, and React. I prefer practical solutions, clean code architecture, and direct answers without excessive pleasantries."
            className="w-full p-3 bg-white dark:bg-[#0f1419] border border-gray-200 dark:border-[#2a3038] rounded-xl text-xs sm:text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-[#6e7681] outline-none transition-all focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 leading-relaxed resize-y min-h-[76px] shadow-2xs"
          />

          {/* Quick Context Pills */}
          <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
            <span className="text-[11px] text-gray-400 dark:text-gray-500 mr-1 flex items-center gap-1">
              <Sparkles size={11} className="text-amber-500" />
              <span>Quick tags:</span>
            </span>
            {contextSuggestions.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleApplyContextSuggestion(tag)}
                className="text-[11px] px-2 py-0.5 rounded-lg bg-white dark:bg-[#1c2128] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-gray-600 dark:text-gray-300 hover:text-emerald-700 dark:hover:text-emerald-300 border border-gray-200 dark:border-[#2e3640] transition-colors cursor-pointer select-none"
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Field 2: Response Style */}
        <div className="p-4 bg-gray-50/70 dark:bg-[#161b22] border border-gray-200/80 dark:border-[#2a3038] rounded-2xl space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-gray-800 dark:text-gray-200">
              How would you like Mika to respond?
            </label>
            <span className="text-[11px] text-gray-400 dark:text-gray-500 font-mono">
              {responseStyle.length}/1000
            </span>
          </div>

          <textarea
            rows={3}
            value={responseStyle}
            maxLength={1000}
            onChange={(e) => {
              const val = e.target.value;
              setResponseStyle(val);
              try {
                localStorage.setItem('mika_response_style', val);
              } catch {}
              showSavedIndicator();
            }}
            placeholder="e.g. Be concise and structured. Use Markdown tables or bullet lists for comparisons. When providing code, write production-ready code with concise docstrings."
            className="w-full p-3 bg-white dark:bg-[#0f1419] border border-gray-200 dark:border-[#2a3038] rounded-xl text-xs sm:text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-[#6e7681] outline-none transition-all focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 leading-relaxed resize-y min-h-[76px] shadow-2xs"
          />

          {/* Quick Style Pills */}
          <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
            <span className="text-[11px] text-gray-400 dark:text-gray-500 mr-1 flex items-center gap-1">
              <Zap size={11} className="text-emerald-500" />
              <span>Style presets:</span>
            </span>
            {styleSuggestions.map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => handleApplyStyleSuggestion(style)}
                className="text-[11px] px-2 py-0.5 rounded-lg bg-white dark:bg-[#1c2128] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-gray-600 dark:text-gray-300 hover:text-emerald-700 dark:hover:text-emerald-300 border border-gray-200 dark:border-[#2e3640] transition-colors cursor-pointer select-none"
              >
                + {style}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. PLAN CARD                                                      */}
      {/* ================================================================= */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-2">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider">
          Plan & License
        </label>
        <div className="p-4 bg-gray-50/80 dark:bg-[#161b22] border border-gray-200/80 dark:border-[#2a3038] rounded-2xl flex items-start justify-between gap-4 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-gray-900 dark:text-gray-100">Free Unlimited</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300/50 dark:border-emerald-700/50">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                Active • 100% On-Device
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
              Full access to local text generation, multimodal vision, real-time web research, and image generation with zero recurring token fees.
            </p>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 4. LOCAL USAGE STATS (GAMIFICATION)                               */}
      {/* ================================================================= */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/80 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Zap size={14} />
            </div>
            <h4 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
              Local Usage Stats
            </h4>
          </div>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
            <Lock size={11} />
            <span>Private Telemetry</span>
          </span>
        </div>

        {/* 3 Gamification Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Card 1: Images Generated */}
          <div className="p-3.5 bg-gray-50/80 dark:bg-[#161b22] border border-gray-200/80 dark:border-[#2a3038] rounded-2xl hover:border-purple-300 dark:hover:border-purple-800/80 transition-all shadow-2xs group">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-purple-100/80 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800/60 flex items-center justify-center text-purple-600 dark:text-purple-400 group-hover:scale-105 transition-transform">
                <ImageIcon size={16} />
              </div>
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Images Generated</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
                {usageStats.imagesGenerated}
              </span>
              <span className="text-[11px] text-gray-400 dark:text-gray-500">creations</span>
            </div>
          </div>

          {/* Card 2: Prompts Sent */}
          <div className="p-3.5 bg-gray-50/80 dark:bg-[#161b22] border border-gray-200/80 dark:border-[#2a3038] rounded-2xl hover:border-blue-300 dark:hover:border-blue-800/80 transition-all shadow-2xs group">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-blue-100/80 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400 group-hover:scale-105 transition-transform">
                <MessageSquare size={16} />
              </div>
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Prompts Sent</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
                {usageStats.promptsSent}
              </span>
              <span className="text-[11px] text-gray-400 dark:text-gray-500">interactions</span>
            </div>
          </div>

          {/* Card 3: Privacy Score */}
          <div className="p-3.5 bg-gray-50/80 dark:bg-[#161b22] border border-gray-200/80 dark:border-[#2a3038] rounded-2xl hover:border-emerald-300 dark:hover:border-emerald-800/80 transition-all shadow-2xs group">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-100/80 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 group-hover:scale-105 transition-transform">
                <ShieldCheck size={16} />
              </div>
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Privacy Score</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                {usageStats.privacyScore}
              </span>
            </div>
          </div>
        </div>

        {/* Local Privacy Guarantee Note */}
        <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 leading-snug">
          <Info size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Your conversations, custom memory instructions, and avatars remain strictly stored on your personal machine.</span>
        </div>
      </div>
    </div>
  );
}
