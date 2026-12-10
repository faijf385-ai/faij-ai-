import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import type { AppSettings, LanguageCode } from '../types/app';
import { FormattedText } from './FormattedText';
import { runOfflineEngine } from '../utils/offlineEngine';
import {
  isWebSpeechRecognitionSupported,
  requestMicrophoneAccess,
  speakText,
  startBrowserSpeechRecognition,
  stopAllSpeech,
  type SpeechRecognitionHandle,
} from '../utils/voice';

interface VoiceTurn {
  id: string;
  question: string;
  answer: string;
  timestamp: number;
  source: 'gemini' | 'offline';
}

interface VoiceAssistantViewProps {
  settings: AppSettings;
  isOnline: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const VoiceAssistantView: React.FC<VoiceAssistantViewProps> = ({
  settings,
  isOnline,
  onUpdateSettings,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<VoiceTurn[]>([]);

  const recRef = useRef<SpeechRecognitionHandle | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioUploadRef = useRef<HTMLInputElement | null>(null);
  const effectiveOffline = settings.offlineMode || !isOnline;

  useEffect(() => {
    return () => {
      stopAllSpeech();
      recRef.current?.stop();
    };
  }, []);

  const submitVoiceQuestion = async (queryText: string) => {
    const clean = queryText.trim();
    if (!clean) return;
    setError(null);
    setIsLoading(true);

    try {
      let answer = '';
      let source: 'gemini' | 'offline' = 'gemini';

      if (effectiveOffline) {
        answer = runOfflineEngine(clean, settings.language, settings.defaultMode);
        source = 'offline';
      } else {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            mode: settings.defaultMode,
            language: settings.language,
            history: turns.slice(-4).flatMap((t) => [
              { role: 'user', text: t.question },
              { role: 'assistant', text: t.answer },
            ]),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Voice assistant request failed.');
        answer = data.text;
      }

      const turn: VoiceTurn = {
        id: `vt_${Date.now()}`,
        question: clean,
        answer,
        timestamp: Date.now(),
        source,
      };
      setTurns((prev) => [turn, ...prev]);

      setIsSpeaking(true);
      void speakText(
        answer,
        settings.language,
        settings.voiceEngine,
        () => setIsSpeaking(false),
        (errMsg) => {
          setIsSpeaking(false);
          setError(errMsg);
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to get voice answer.');
    } finally {
      setIsLoading(false);
    }
  };

  const startAudioRecordingFallback = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    mediaRecorderRef.current = recorder;
    setIsRecordingAudio(true);

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setIsRecordingAudio(false);
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const reader = new FileReader();
      reader.onloadend = async () => {
        setIsLoading(true);
        try {
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: String(reader.result),
              mimeType: blob.type || 'audio/webm',
              language: settings.language,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Audio transcription failed');
          if (data.text) {
            setTranscript(data.text);
            await submitVoiceQuestion(data.text);
          } else {
            setError('No speech heard in recording.');
            setIsLoading(false);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Transcription error');
          setIsLoading(false);
        }
      };
      reader.readAsDataURL(blob);
    };
    recorder.start();
  };

  const handleToggleMic = async () => {
    stopAllSpeech();
    setIsSpeaking(false);
    setError(null);

    if (isListening) {
      recRef.current?.stop();
      recRef.current = null;
      setIsListening(false);
      if (transcript.trim()) {
        void submitVoiceQuestion(transcript);
      }
      return;
    }

    if (isRecordingAudio) {
      mediaRecorderRef.current?.stop();
      return;
    }

    const perm = await requestMicrophoneAccess();
    if (!perm.granted) {
      setError(perm.reason || 'Microphone permission is required.');
      return;
    }

    if (isWebSpeechRecognitionSupported()) {
      setTranscript('');
      setIsListening(true);
      let fellBack = false;
      recRef.current = startBrowserSpeechRecognition(
        settings.language,
        (text, isFinal) => {
          setTranscript(text);
          if (isFinal && text.trim()) {
            setIsListening(false);
            recRef.current?.stop();
            recRef.current = null;
            void submitVoiceQuestion(text);
          }
        },
        (errMsg) => {
          if (!fellBack && (errMsg.includes('not-allowed') || errMsg.includes('permission'))) {
            fellBack = true;
            recRef.current = null;
            void startAudioRecordingFallback().catch(() => {
              setError(errMsg);
              setIsListening(false);
            });
            return;
          }
          setError(errMsg);
          setIsListening(false);
        },
        () => {
          if (!fellBack) {
            setIsListening(false);
          }
        }
      );
      return;
    }

    try {
      await startAudioRecordingFallback();
    } catch {
      setError('Microphone permission denied.');
      setIsRecordingAudio(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 py-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Voice AI Assistant</h1>
            <p className="text-sm text-[var(--faij-text-muted)]">
              Speak naturally in Hindi, Hinglish, English, or Urdu and hear instant spoken replies.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(
              [
                { code: 'hi', label: 'हिन्दी' },
                { code: 'hinglish', label: 'Hinglish' },
                { code: 'en', label: 'English' },
                { code: 'ur', label: 'اردو' },
              ] as Array<{ code: LanguageCode; label: string }>
            ).map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => onUpdateSettings({ language: l.code })}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  settings.language === l.code
                    ? 'bg-[var(--faij-accent)] text-[var(--faij-accent-fg)] border-transparent'
                    : 'bg-[var(--faij-surface)] border-[var(--faij-border)] text-[var(--faij-text-muted)]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Voice Control Card */}
        <div className="rounded-3xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-6 sm:p-8 flex flex-col items-center text-center gap-5">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void handleToggleMic()}
            aria-label={isListening || isRecordingAudio ? 'Stop microphone' : 'Start speaking'}
            className={`w-24 h-24 rounded-full flex items-center justify-center transition-transform active:scale-95 shadow-md ${
              isListening || isRecordingAudio
                ? 'bg-red-900/80 border border-red-500/60 text-[var(--faij-accent-fg)]'
                : 'bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] text-[var(--faij-accent-fg)]'
            }`}
          >
            {isListening || isRecordingAudio ? (
              <MicOff className="w-9 h-9 text-rose-400" />
            ) : (
              <Mic className="w-9 h-9 text-cyan-300" />
            )}
          </button>

          <div className="space-y-1">
            <div className="text-base font-semibold">
              {isLoading
                ? 'Thinking...'
                : isListening || isRecordingAudio
                  ? 'Listening — tap again to stop'
                  : isSpeaking
                    ? 'Speaking answer — stops automatically when finished'
                    : 'Tap the microphone to ask a question'}
            </div>
            <div className="text-xs text-[var(--faij-text-muted)]">
              Voice Output: {settings.voiceEngine === 'gemini' ? 'Gemini Neural TTS' : 'Device Speech'} ·{' '}
              {effectiveOffline ? 'Offline Engine' : 'Gemini Cloud'}
            </div>
          </div>

          {/* Editable Transcript + Manual Submit */}
          <div className="w-full max-w-xl flex gap-2">
            <input
              type="text"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitVoiceQuestion(transcript);
              }}
              placeholder="Spoken words appear here (or type to test voice reply)..."
              className="flex-1 min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3.5 text-sm placeholder:text-[var(--faij-text-muted)]/75 focus:outline-none focus:ring-2 focus:ring-[var(--faij-accent-border)]"
            />
            <button
              type="button"
              disabled={!transcript.trim() || isLoading}
              onClick={() => void submitVoiceQuestion(transcript)}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--faij-accent)] text-[var(--faij-accent-fg)] text-sm font-medium disabled:opacity-40 flex items-center gap-1.5"
            >
              <Send className="w-4 h-4 text-sky-300" />
              Ask
            </button>
          </div>

          {isSpeaking && (
            <button
              type="button"
              onClick={() => {
                stopAllSpeech();
                setIsSpeaking(false);
              }}
              className="min-h-[40px] px-4 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] text-xs font-medium flex items-center gap-2"
            >
              <VolumeX className="w-4 h-4 text-amber-400" />
              Stop Speaking
            </button>
          )}

          {error && (
            <div className="w-full max-w-xl px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-[var(--faij-text)] space-y-2.5 text-left">
              <div>{error}</div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleMic()}
                  className="min-h-[36px] px-3 rounded-lg bg-[var(--faij-accent)] text-[var(--faij-accent-fg)] font-semibold"
                >
                  Allow Mic / Retry
                </button>
                <button
                  type="button"
                  onClick={() => audioUploadRef.current?.click()}
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface)] text-[var(--faij-text)] font-medium"
                >
                  Upload Voice File
                </button>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface)] text-[var(--faij-text)] font-medium inline-flex items-center"
                >
                  Open App in New Tab
                </a>
              </div>
            </div>
          )}
          <input
            ref={audioUploadRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const reader = new FileReader();
              reader.onloadend = async () => {
                setError(null);
                setIsLoading(true);
                try {
                  const res = await fetch('/api/transcribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      audioBase64: String(reader.result),
                      mimeType: file.type || 'audio/mp3',
                      language: settings.language,
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error || 'Audio transcription failed');
                  if (data.text) {
                    setTranscript(data.text);
                    await submitVoiceQuestion(data.text);
                  } else {
                    setError('No speech heard in audio file.');
                    setIsLoading(false);
                  }
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Transcription error');
                  setIsLoading(false);
                }
              };
              reader.readAsDataURL(file);
            }}
          />
        </div>

        {/* Voice Conversation History */}
        {turns.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--faij-text-muted)]">Recent Voice Answers</h2>
            {turns.map((t) => (
              <div
                key={t.id}
                className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm font-semibold">{t.question}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSpeaking(true);
                      void speakText(
                        t.answer,
                        settings.language,
                        settings.voiceEngine,
                        () => setIsSpeaking(false),
                        () => setIsSpeaking(false)
                      );
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1 shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                    Replay
                  </button>
                </div>
                <div className="text-sm text-[var(--faij-text)] pt-1 border-t border-[var(--faij-border)]">
                  <FormattedText text={t.answer} rtl={settings.language === 'ur'} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
