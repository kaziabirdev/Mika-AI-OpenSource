/**
 * Client-side Rich Media Attachment helpers:
 * - Image File -> Data URL + managed preview URL
 * - Video File (.mp4, .webm, .mov, .mkv) -> first-frame thumbnail, duration label,
 *   and 4–6 evenly-spaced JPEG keyframes for universal Vision model support
 * - Dynamic active-model capability resolution
 */

export const MAX_ATTACHMENTS = 20;
export const MAX_VIDEO_ATTACHMENTS = 4;

const VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv|m4v|avi)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;

const EXPLICIT_TEXT_ONLY_RE = /(?:deepseek-r1|deepseek-coder|deepseek-chat|qwq-32b|phi-4(?!-multimodal)|llama-3\.1|llama-3\.3|gemma-2|mistral-nemo|nemotron|qwen-?2\.5-(?:7b|14b|32b|72b)(?!.*vl)|llama-3\.2-(?:1b|3b)|gemma-4-e2b-router)/i;
const VISION_HEURISTIC_RE = /(?:^|[-_/.])(?:vl|vlm|vision|llava|minicpm-v|pixtral|moondream|internvl|cogvlm|idefics|paligemma|molmo|qvq|multimodal)(?:$|[-_/.0-9])|qwen[\d.]*-vl|gemini-(?:1\.5|2|3|4)|gpt-(?:4o|4\.1|4\.5|5|6)|chatgpt-4o|\bo1(?!-mini)\b|\bo3\b|\bo4\b|claude-(?:3|4|5|sonnet|opus|haiku|fable)|gemma-3-(?:vision|4b|12b|27b)|llama-3\.2-(?:11b|90b)-vision|llama-4|grok-2-vision|grok-3|grok-4/i;
const NATIVE_VIDEO_RE = /gemini-(?:1\.5|2|3|4)|qwen2\.5-vl|qwen2-vl/i;

export function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_EXT_RE.test(file.name || '');
}

export function isVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(file.name || '');
}

export function formatVideoDuration(seconds) {
  const secs = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function processImageAttachment(file) {
  const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const previewUrl = URL.createObjectURL(file);
  const dataUrl = await readFileAsDataUrl(file);
  return {
    id,
    type: 'image',
    name: file.name || `image-${Date.now()}.png`,
    mime: file.type || 'image/png',
    size: file.size || 0,
    previewUrl,
    dataUrl,
    file
  };
}

function captureVideoFrame(videoEl, maxWidth = 640, quality = 0.78) {
  const vw = videoEl.videoWidth || 640;
  const vh = videoEl.videoHeight || 360;
  const scale = vw > maxWidth ? maxWidth / vw : 1;
  const cw = Math.max(1, Math.round(vw * scale));
  const ch = Math.max(1, Math.round(vh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(videoEl, 0, 0, cw, ch);
  return canvas.toDataURL('image/jpeg', quality);
}

function seekVideoTo(videoEl, timeSec) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      videoEl.removeEventListener('seeked', done);
      videoEl.removeEventListener('error', done);
      resolve();
    };
    videoEl.addEventListener('seeked', done, { once: true });
    videoEl.addEventListener('error', done, { once: true });
    setTimeout(done, 1500);
    try {
      videoEl.currentTime = Math.max(0, timeSec);
    } catch {
      done();
    }
  });
}

/**
 * Generates a client-side first-frame thumbnail, duration label, and 5 evenly-spaced
 * JPEG keyframes from an attached video file.
 */
export async function processVideoAttachment(file, keyframeCount = 5) {
  const id = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const previewUrl = URL.createObjectURL(file);
  const videoEl = document.createElement('video');
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.preload = 'auto';
  videoEl.src = previewUrl;

  let durationSeconds = 0;
  let thumbnailDataUrl = '';
  const keyframes = [];

  try {
    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        videoEl.removeEventListener('loadeddata', done);
        videoEl.removeEventListener('error', done);
        resolve();
      };
      videoEl.addEventListener('loadeddata', done, { once: true });
      videoEl.addEventListener('error', done, { once: true });
      setTimeout(done, 3500);
    });

    durationSeconds = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;

    // Capture crisp first-frame thumbnail
    const firstSeek = durationSeconds > 0.3 ? Math.min(0.25, durationSeconds * 0.1) : 0;
    await seekVideoTo(videoEl, firstSeek);
    thumbnailDataUrl = captureVideoFrame(videoEl, 320, 0.82);

    // Extract 4-6 evenly spaced keyframes across the clip for Vision models
    const count = Math.max(4, Math.min(6, keyframeCount));
    if (durationSeconds > 0.4) {
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0.5 : (0.06 + (0.88 * i) / (count - 1));
        await seekVideoTo(videoEl, durationSeconds * frac);
        const frame = captureVideoFrame(videoEl, 720, 0.76);
        if (frame) keyframes.push(frame);
      }
    } else if (thumbnailDataUrl) {
      keyframes.push(thumbnailDataUrl);
    }
  } catch (err) {
    console.warn('Video keyframe extraction notice:', err);
  } finally {
    try {
      videoEl.removeAttribute('src');
      videoEl.load();
    } catch {}
  }

  return {
    id,
    type: 'video',
    name: file.name || `video-${Date.now()}.mp4`,
    mime: file.type || 'video/mp4',
    size: file.size || 0,
    durationSeconds,
    durationLabel: formatVideoDuration(durationSeconds),
    thumbnailDataUrl,
    keyframes,
    previewUrl,
    file
  };
}

export function revokeMediaAttachmentUrl(item) {
  if (item && item.previewUrl && typeof item.previewUrl === 'string' && item.previewUrl.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(item.previewUrl);
    } catch {}
  }
}

export function resolveActiveModelCapabilities(activeModel, hubModelsMap = {}, llmDownloadStates = {}) {
  const modelId = typeof activeModel === 'string' ? activeModel : (activeModel?.id || '');
  const idStr = String(modelId || '').trim();

  if (activeModel && typeof activeModel === 'object' && activeModel.capabilities && typeof activeModel.capabilities.vision === 'boolean') {
    return activeModel.capabilities;
  }
  if (idStr && hubModelsMap?.[idStr]?.capabilities) {
    return hubModelsMap[idStr].capabilities;
  }
  if (idStr && llmDownloadStates?.[idStr]?.capabilities) {
    return llmDownloadStates[idStr].capabilities;
  }
  if (activeModel?.supports_vision || hubModelsMap?.[idStr]?.supports_vision || llmDownloadStates?.[idStr]?.supports_vision) {
    return {
      vision: true,
      video: true,
      native_video: false,
      video_via_keyframes: true,
      audio: false,
      files: true,
      source: 'mmproj'
    };
  }
  if (!idStr || idStr === 'auto') {
    return {
      vision: true,
      video: true,
      native_video: false,
      video_via_keyframes: true,
      audio: false,
      files: true,
      source: 'heuristic'
    };
  }
  const combined = `${idStr} ${activeModel?.name || ''}`;
  if (EXPLICIT_TEXT_ONLY_RE.test(combined)) {
    return {
      vision: false,
      video: false,
      native_video: false,
      video_via_keyframes: false,
      audio: false,
      files: true,
      source: 'heuristic'
    };
  }
  const hasVision = VISION_HEURISTIC_RE.test(combined);
  const nativeVideo = NATIVE_VIDEO_RE.test(combined);
  return {
    vision: hasVision,
    video: hasVision || nativeVideo,
    native_video: nativeVideo,
    video_via_keyframes: hasVision && !nativeVideo,
    audio: false,
    files: true,
    source: 'heuristic'
  };
}
