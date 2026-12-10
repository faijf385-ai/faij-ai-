import type { LanguageCode, VoiceEngine } from '../types/app';

let activeAudio: HTMLAudioElement | null = null;
let ttsAbortController: AbortController | null = null;
let speechGenerationId = 0;
let speechSafetyTimer: ReturnType<typeof setTimeout> | null = null;

function clearSafetyTimer(): void {
  if (speechSafetyTimer !== null) {
    clearTimeout(speechSafetyTimer);
    speechSafetyTimer = null;
  }
}

export function getSpeechLangTag(language: LanguageCode): string {
  switch (language) {
    case 'hi':
      return 'hi-IN';
    case 'hinglish':
      return 'en-IN';
    case 'ur':
      return 'ur-PK';
    case 'en':
    default:
      return 'en-US';
  }
}

export function stopAllSpeech(): void {
  speechGenerationId += 1;
  clearSafetyTimer();

  if (ttsAbortController) {
    try {
      ttsAbortController.abort();
    } catch {
      // ignore abort error
    }
    ttsAbortController = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore synthesis cancel error
    }
  }

  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore audio stop error
    }
    activeAudio = null;
  }
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' code snippet ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#`~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSpeechChunks(text: string, maxLen = 180): string[] {
  const sentences = text
    .split(/(?<=[।.!?؟\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      const words = sentence.split(/\s+/);
      let part = '';
      for (const word of words) {
        if (part && part.length + word.length + 1 > maxLen) {
          chunks.push(part);
          part = word;
        } else {
          part = part ? `${part} ${word}` : word;
        }
      }
      if (part) chunks.push(part);
      continue;
    }

    if (current && current.length + sentence.length + 1 > maxLen) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [text];
}

function pickVoiceForLanguage(language: LanguageCode): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return undefined;

  const langTag = getSpeechLangTag(language).toLowerCase();
  const prefix = langTag.slice(0, 2);

  return (
    voices.find((v) => v.lang.toLowerCase() === langTag) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    (language === 'hinglish'
      ? voices.find((v) => v.lang.toLowerCase().startsWith('hi') || v.lang.toLowerCase().startsWith('en'))
      : undefined)
  );
}

export async function speakText(
  rawText: string,
  language: LanguageCode,
  engine: VoiceEngine = 'browser',
  onEnd?: () => void,
  onError?: (msg: string) => void
): Promise<void> {
  stopAllSpeech();
  const myGen = speechGenerationId;

  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    clearSafetyTimer();
    onEnd?.();
  };

  const text = cleanTextForSpeech(rawText);
  if (!text) {
    finishOnce();
    return;
  }

  if (engine === 'gemini' && navigator.onLine) {
    const controller = new AbortController();
    ttsAbortController = controller;
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ text: text.slice(0, 1200), voiceName: 'Kore' }),
      });
      if (myGen !== speechGenerationId) return;

      const data = await res.json();
      if (myGen !== speechGenerationId) return;

      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Gemini TTS failed');
      }

      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audio.loop = false;
      activeAudio = audio;

      audio.onended = () => {
        if (activeAudio === audio) activeAudio = null;
        if (myGen === speechGenerationId) {
          finishOnce();
        }
      };
      audio.onerror = () => {
        if (activeAudio === audio) activeAudio = null;
        if (myGen === speechGenerationId) {
          onError?.('Could not play generated speech audio.');
          finishOnce();
        }
      };

      await audio.play();
      return;
    } catch (err) {
      if (myGen !== speechGenerationId || (err as Error)?.name === 'AbortError') {
        return;
      }
      // Fall back gracefully to browser speechSynthesis
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onError?.(err instanceof Error ? err.message : 'Speech playback unavailable.');
        finishOnce();
        return;
      }
    } finally {
      if (ttsAbortController === controller) {
        ttsAbortController = null;
      }
    }
  }

  if (myGen !== speechGenerationId) return;

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onError?.('Speech output is not supported in this browser.');
    finishOnce();
    return;
  }

  const chunks = splitSpeechChunks(text.slice(0, 2400));
  const langTag = getSpeechLangTag(language);
  const selectedVoice = pickVoiceForLanguage(language);

  const speakChunkAt = (index: number) => {
    if (myGen !== speechGenerationId) return;
    if (index >= chunks.length) {
      // Ensure speech synthesis is completely idle and silent after the last sentence
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
      finishOnce();
      return;
    }

    const chunkText = chunks[index];
    const utterance = new SpeechSynthesisUtterance(chunkText);
    utterance.lang = langTag;
    utterance.rate = 1.0;
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }

    let advanced = false;
    const advance = (hadError = false) => {
      if (advanced) return;
      advanced = true;
      clearSafetyTimer();
      if (myGen !== speechGenerationId) return;
      if (hadError) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        finishOnce();
        return;
      }
      speakChunkAt(index + 1);
    };

    utterance.onend = () => advance(false);
    utterance.onerror = () => advance(true);

    // Watchdog so a stalled mobile SpeechSynthesis engine cannot stay stuck forever
    const estimatedMs = Math.max(8000, chunkText.length * 140 + 4000);
    clearSafetyTimer();
    speechSafetyTimer = setTimeout(() => advance(false), estimatedMs);

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      advance(true);
    }
  };

  speakChunkAt(0);
}

export interface SpeechRecognitionHandle {
  stop: () => void;
}

export function isWebSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export async function requestMicrophoneAccess(): Promise<{ granted: boolean; deniedPermanent?: boolean; reason?: string }> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      granted: false,
      reason: 'इस ब्राउज़र में माइक्रोफोन रिकॉर्डिंग उपलब्ध नहीं है। (Microphone API unavailable)',
    };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return { granted: true };
  } catch (err) {
    const name = (err as { name?: string })?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return {
        granted: false,
        deniedPermanent: true,
        reason:
          'माइक्रोफोन अनुमति (Microphone Permission) बंद है। एड्रेस बार के Lock/Settings आइकन पर टैप करके Microphone को Allow करें, या नीचे "Retry Permission" / "Upload Audio" का उपयोग करें।',
      };
    }
    return {
      granted: false,
      reason: 'माइक्रोफोन शुरू नहीं हो सका। कृपया डिवाइस का माइक चेक करें।',
    };
  }
}

export function startBrowserSpeechRecognition(
  language: LanguageCode,
  onTranscript: (text: string, isFinal: boolean) => void,
  onError: (msg: string) => void,
  onEnd: () => void
): SpeechRecognitionHandle | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
      onerror: ((event: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
      onerror: ((event: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
  };

  const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Rec) return null;

  const recognition = new Rec();
  recognition.lang = getSpeechLangTag(language);
  recognition.interimResults = true;
  recognition.continuous = false;

  let finalEmitted = false;
  let ended = false;

  recognition.onresult = (event) => {
    if (finalEmitted || ended) return;
    let combined = '';
    let isFinal = false;
    for (let i = 0; i < event.results.length; i++) {
      combined += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    if (isFinal) {
      finalEmitted = true;
    }
    onTranscript(combined.trim(), isFinal);
  };

  recognition.onerror = (event) => {
    if (event.error === 'not-allowed') {
      onError('Microphone permission denied. Please allow mic access in browser settings.');
    } else if (event.error === 'no-speech') {
      onError('No speech detected. Try speaking closer to the microphone.');
    } else if (event.error !== 'aborted') {
      onError(`Voice input error: ${event.error}`);
    }
  };

  recognition.onend = () => {
    if (ended) return;
    ended = true;
    onEnd();
  };
  recognition.start();

  return {
    stop: () => {
      ended = true;
      try {
        recognition.stop();
      } catch {
        // ignore already stopped
      }
    },
  };
}
