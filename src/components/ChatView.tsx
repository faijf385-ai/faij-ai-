import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Menu,
  Mic,
  MicOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ChatMessage,
  ChatMode,
  ChatSession,
  ImageAttachment,
  LanguageCode,
} from '../types/app';
import { FormattedText } from './FormattedText';
import { compressImageFile, downloadChatSession } from '../utils/imageUtils';
import { runOfflineEngine } from '../utils/offlineEngine';
import {
  isWebSpeechRecognitionSupported,
  speakText,
  startBrowserSpeechRecognition,
  stopAllSpeech,
  type SpeechRecognitionHandle,
} from '../utils/voice';

const QUICK_TEST_PROMPTS: Array<{ label: string; mode?: ChatMode }> = [
  { label: 'रासायनिक अभिक्रिया क्या है?', mode: 'student' },
  { label: 'प्रकाश संश्लेषण क्या है?', mode: 'student' },
  { label: 'भारत की राजधानी क्या है?', mode: 'general' },
  { label: '25 × 48 कितना होता है?', mode: 'general' },
  { label: 'Translate: I love my mother.', mode: 'general' },
  { label: 'एक नई हिंदी कविता लिखो', mode: 'general' },
];

const LANGUAGE_LABELS: Array<{ code: LanguageCode; label: string }> = [
  { code: 'hi', label: 'हिन्दी' },
  { code: 'hinglish', label: 'Hinglish' },
  { code: 'en', label: 'English' },
  { code: 'ur', label: 'اردو' },
];

function buildAutoTitle(text?: string, attachmentName?: string): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return (attachmentName || 'Photo Question').slice(0, 44);
  return clean.length > 44 ? `${clean.slice(0, 44).trim()}…` : clean;
}

function getDateGroupLabel(timestamp: number): string {
  const d = new Date(timestamp || Date.now());
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfItemDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfItemDay) / 86400000);

  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays <= 7) return 'Previous 7 Days';
  if (diffDays <= 30) return 'Previous 30 Days';
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatHistoryTime(timestamp: number): string {
  const d = new Date(timestamp || Date.now());
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

interface ChatViewProps {
  sessions: ChatSession[];
  activeSession: ChatSession;
  settings: AppSettings;
  isOnline: boolean;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  onRenameSession: (id: string, nextTitle: string) => void;
  onUpdateSession: (updater: (prev: ChatSession) => ChatSession) => void;
  onUpdateSessionById: (sessionId: string, updater: (prev: ChatSession) => ChatSession) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  sessions,
  activeSession,
  settings,
  isOnline,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  onRenameSession,
  onUpdateSession,
  onUpdateSessionById,
  onUpdateSettings,
}) => {
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<ImageAttachment | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const [showDesktopSidebar, setShowDesktopSidebar] = useState(true);
  const [historyQuery, setHistoryQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionHandle | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const effectiveOffline = settings.offlineMode || !isOnline;

  const groupedHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    const sorted = [...sessions].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const filtered = q
      ? sorted.filter(
          (s) =>
            (s.title || '').toLowerCase().includes(q) ||
            s.messages.some((m) => m.text.toLowerCase().includes(q))
        )
      : sorted;

    const groups: Array<{ label: string; items: ChatSession[] }> = [];
    for (const s of filtered) {
      const label = getDateGroupLabel(s.updatedAt || Date.now());
      const existing = groups.find((g) => g.label === label);
      if (existing) {
        existing.items.push(s);
      } else {
        groups.push({ label, items: [s] });
      }
    }
    return groups;
  }, [sessions, historyQuery]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeSession.messages.length, isGenerating]);

  useEffect(() => {
    setEditingMsgId(null);
    setEditingText('');
    setDownloadMenuOpen(false);
  }, [activeSession.id]);

  useEffect(() => {
    return () => {
      stopAllSpeech();
    };
  }, []);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setErrorBanner(null);
      const compressed = await compressImageFile(file);
      setAttachment(compressed);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to attach image.');
    }
  };

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    stopAllSpeech();
    setSpeakingId(null);
    setIsGenerating(false);
  };

  const runConversationTurn = async ({
    targetSessionId,
    promptText,
    currentAttachment,
    currentMode,
    currentLang,
    baseMessages,
    editedMessageId,
  }: {
    targetSessionId: string;
    promptText: string;
    currentAttachment: ImageAttachment | null;
    currentMode: ChatMode;
    currentLang: LanguageCode;
    baseMessages: ChatMessage[];
    editedMessageId?: string;
  }) => {
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: editedMessageId || `u_${now}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: promptText || 'Analyze attached photo',
      timestamp: now,
      image: currentAttachment ?? undefined,
      edited: Boolean(editedMessageId),
    };

    const assistantId = `a_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const historySnapshot = baseMessages
      .filter((m) => !m.error)
      .map((m) => ({ role: m.role, text: m.text }));
    const isFirstUser = baseMessages.every((m) => m.role !== 'user');

    onUpdateSessionById(targetSessionId, (prev) => ({
      ...prev,
      mode: currentMode,
      title:
        !prev.customTitle && (isFirstUser || prev.title === 'New Chat')
          ? buildAutoTitle(promptText, currentAttachment?.name)
          : prev.title,
      updatedAt: Date.now(),
      messages: [...baseMessages, userMsg],
    }));

    if (effectiveOffline) {
      if (currentAttachment) {
        const offlinePhotoMsg: ChatMessage = {
          id: assistantId,
          role: 'assistant',
          text:
            currentLang === 'hi'
              ? 'फ़ोटो समझने के लिए Online Gemini Mode आवश्यक है। कृपया इंटरनेट से जुड़ें और Offline Mode बंद करें।'
              : 'Photo understanding requires Online Gemini Mode. Please connect to the internet and turn off Offline Mode.',
          timestamp: Date.now(),
          source: 'offline',
        };
        onUpdateSessionById(targetSessionId, (prev) => ({
          ...prev,
          updatedAt: Date.now(),
          messages: [...prev.messages, offlinePhotoMsg],
        }));
        return;
      }

      const reply = runOfflineEngine(promptText, currentLang, currentMode);
      const offlineMsg: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        text: reply,
        timestamp: Date.now(),
        source: 'offline',
      };
      onUpdateSessionById(targetSessionId, (prev) => ({
        ...prev,
        updatedAt: Date.now(),
        messages: [...prev.messages, offlineMsg],
      }));
      if (settings.autoSpeakVoice && reply.trim()) {
        setSpeakingId(assistantId);
        void speakText(
          reply,
          currentLang,
          settings.voiceEngine,
          () => setSpeakingId(null),
          () => setSpeakingId(null)
        );
      }
      return;
    }

    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    // Insert placeholder assistant message for live streaming
    onUpdateSessionById(targetSessionId, (prev) => ({
      ...prev,
      updatedAt: Date.now(),
      messages: [
        ...prev.messages,
        {
          id: assistantId,
          role: 'assistant',
          text: '',
          timestamp: Date.now(),
          source: 'gemini',
        },
      ],
    }));

    try {
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: promptText,
          history: historySnapshot,
          mode: currentMode,
          language: currentLang,
          image: currentAttachment
            ? { mimeType: currentAttachment.mimeType, data: currentAttachment.data }
            : undefined,
        }),
      });

      if (!response.ok || !response.body) {
        const errJson = await response.json().catch(() => ({ error: `Server error (${response.status})` }));
        throw new Error(errJson.error || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assembled = '';

      const processEvents = (rawChunk: string, flushAll = false) => {
        buffer += rawChunk;
        const events = buffer.split('\n\n');
        buffer = flushAll ? '' : events.pop() || '';
        for (const evt of events) {
          const dataLines = evt
            .split('\n')
            .filter((l) => l.startsWith('data: '))
            .map((l) => l.slice(6));
          for (const jsonStr of dataLines) {
            if (!jsonStr.trim()) continue;
            const payload = JSON.parse(jsonStr) as {
              chunk?: string;
              error?: string;
              done?: boolean;
            };
            if (payload.error) {
              throw new Error(payload.error);
            }
            if (payload.chunk) {
              assembled += payload.chunk;
              onUpdateSessionById(targetSessionId, (prev) => ({
                ...prev,
                updatedAt: Date.now(),
                messages: prev.messages.map((m) =>
                  m.id === assistantId ? { ...m, text: assembled } : m
                ),
              }));
            }
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          processEvents(decoder.decode(), true);
          break;
        }
        processEvents(decoder.decode(value, { stream: true }), false);
      }

      // If stream ended without text, automatically fall back to unary /api/chat
      if (!assembled.trim()) {
        const unaryRes = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: promptText,
            history: historySnapshot,
            mode: currentMode,
            language: currentLang,
            image: currentAttachment
              ? { mimeType: currentAttachment.mimeType, data: currentAttachment.data }
              : undefined,
          }),
        });
        const unaryData = await unaryRes.json();
        if (!unaryRes.ok || !unaryData.text) {
          throw new Error(unaryData.error || 'No response was returned. Please retry.');
        }
        assembled = unaryData.text;
        onUpdateSessionById(targetSessionId, (prev) => ({
          ...prev,
          updatedAt: Date.now(),
          messages: prev.messages.map((m) =>
            m.id === assistantId ? { ...m, text: assembled } : m
          ),
        }));
      }

      if (settings.autoSpeakVoice && assembled.trim()) {
        setSpeakingId(assistantId);
        void speakText(
          assembled,
          currentLang,
          settings.voiceEngine,
          () => setSpeakingId(null),
          () => setSpeakingId(null)
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to reach AI backend.';
      setErrorBanner(msg);
      onUpdateSessionById(targetSessionId, (prev) => ({
        ...prev,
        updatedAt: Date.now(),
        messages: prev.messages.map((m) =>
          m.id === assistantId
            ? { ...m, text: msg, error: true }
            : m
        ),
      }));
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleSend = async (overrideText?: string, overrideMode?: ChatMode) => {
    const textToSend = (overrideText ?? input).trim();
    if ((!textToSend && !attachment) || isGenerating) return;

    stopAllSpeech();
    setSpeakingId(null);
    setEditingMsgId(null);
    setErrorBanner(null);

    const currentAttachment = attachment;
    if (!overrideText) setInput('');
    setAttachment(null);

    await runConversationTurn({
      targetSessionId: activeSession.id,
      promptText: textToSend,
      currentAttachment,
      currentMode: overrideMode ?? activeSession.mode,
      currentLang: activeSession.language,
      baseMessages: activeSession.messages,
    });
  };

  const handleSaveEdit = async (msgId: string) => {
    const cleanEdited = editingText.trim();
    if (!cleanEdited || isGenerating) return;

    const msgIndex = activeSession.messages.findIndex((m) => m.id === msgId);
    if (msgIndex === -1) return;

    const originalMsg = activeSession.messages[msgIndex];
    const priorMessages = activeSession.messages.slice(0, msgIndex);

    stopAllSpeech();
    setSpeakingId(null);
    setErrorBanner(null);
    setEditingMsgId(null);
    setEditingText('');

    await runConversationTurn({
      targetSessionId: activeSession.id,
      promptText: cleanEdited,
      currentAttachment: originalMsg.image ?? null,
      currentMode: activeSession.mode,
      currentLang: activeSession.language,
      baseMessages: priorMessages,
      editedMessageId: msgId,
    });
  };

  const startMediaRecorderFallback = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    recorderRef.current = recorder;
    setIsListening(true);

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setIsListening(false);
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: String(reader.result),
              mimeType: blob.type || 'audio/webm',
              language: activeSession.language,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Transcription failed');
          if (data.text) {
            setInput((prev) => (prev ? `${prev} ${data.text}` : data.text));
          }
        } catch (err) {
          setErrorBanner(err instanceof Error ? err.message : 'Transcription error');
        }
      };
      reader.readAsDataURL(blob);
    };
    recorder.start();
  };

  const toggleVoiceInput = async () => {
    if (isListening) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    setErrorBanner(null);
    stopAllSpeech();
    setSpeakingId(null);

    // Explicitly request mic permission first so native browser Allow dialog opens
    const { requestMicrophoneAccess } = await import('../utils/voice');
    const perm = await requestMicrophoneAccess();
    if (!perm.granted) {
      setErrorBanner(perm.reason || 'Microphone permission is required.');
      return;
    }

    if (isWebSpeechRecognitionSupported()) {
      setIsListening(true);
      const baseText = input;
      let fellBack = false;
      recognitionRef.current = startBrowserSpeechRecognition(
        activeSession.language,
        (transcript, isFinal) => {
          if (isFinal && !baseText.trim() && transcript.trim()) {
            setIsListening(false);
            recognitionRef.current?.stop();
            recognitionRef.current = null;
            setInput('');
            void handleSend(transcript.trim());
            return;
          }
          setInput(baseText ? `${baseText} ${transcript}` : transcript);
        },
        (err) => {
          if (!fellBack && (err.includes('not-allowed') || err.includes('permission'))) {
            fellBack = true;
            recognitionRef.current = null;
            void startMediaRecorderFallback().catch(() => {
              setErrorBanner(err);
              setIsListening(false);
            });
            return;
          }
          setErrorBanner(err);
          setIsListening(false);
        },
        () => {
          if (!fellBack) {
            setIsListening(false);
            recognitionRef.current = null;
          }
        }
      );
      return;
    }

    try {
      await startMediaRecorderFallback();
    } catch {
      setIsListening(false);
      setErrorBanner('Microphone permission denied or unavailable.');
    }
  };

  const handleCopy = async (id: string, text: string) => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      // fall through to textarea fallback
    }
    if (!copied) {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        copied = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    }
  };

  const handleSpeak = (id: string, text: string) => {
    if (speakingId === id) {
      stopAllSpeech();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    void speakText(
      text,
      activeSession.language,
      settings.voiceEngine,
      () => setSpeakingId(null),
      (errMsg) => {
        setSpeakingId(null);
        setErrorBanner(errMsg);
      }
    );
  };

  const renderHistorySidebar = (isMobile = false) => (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-[var(--faij-border)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">Chat History</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                if (isMobile) setShowMobileHistory(false);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--faij-accent)] text-[var(--faij-accent-fg)] hover:bg-[var(--faij-accent-hover)] transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-300" />
              New Chat
            </button>
            {isMobile && (
              <button
                type="button"
                onClick={() => setShowMobileHistory(false)}
                aria-label="Close history"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-[var(--faij-surface-muted)]"
              >
                <X className="w-4 h-4 text-rose-400" />
              </button>
            )}
          </div>
        </div>

        {/* Search Chat History */}
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-sky-400 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={historyQuery}
            onChange={(e) => setHistoryQuery(e.target.value)}
            placeholder="Search chat history..."
            aria-label="Search chat history"
            className="w-full min-h-[38px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] pl-8 pr-8 text-xs placeholder:text-[var(--faij-text-muted)]/75 focus:outline-none focus:ring-2 focus:ring-[var(--faij-accent-border)]"
          />
          {historyQuery && (
            <button
              type="button"
              onClick={() => setHistoryQuery('')}
              aria-label="Clear search"
              className="absolute right-2 min-h-[28px] min-w-[28px] flex items-center justify-center rounded-md hover:bg-[var(--faij-surface-muted)]"
            >
              <X className="w-3.5 h-3.5 text-rose-400" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {groupedHistory.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-[var(--faij-text-muted)]">
            No matching chats found.
          </div>
        ) : (
          groupedHistory.map((group) => (
            <div key={group.label} className="space-y-1">
              <div className="px-2.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--faij-text-muted)]">
                {group.label}
              </div>
              {group.items.map((s) => {
                const active = s.id === activeSession.id;
                const isRenaming = renamingId === s.id;
                const isDeleting = confirmDeleteId === s.id;

                return (
                  <div
                    key={s.id}
                    className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 transition-colors ${
                      active
                        ? 'bg-[var(--faij-accent-soft)] border border-[var(--faij-accent-border)]/40 text-[var(--faij-text)] font-semibold'
                        : 'hover:bg-[var(--faij-surface-muted)] border border-transparent'
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onRenameSession(s.id, renameDraft);
                          setRenamingId(null);
                        }}
                        className="flex-1 flex items-center gap-1 min-w-0"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="flex-1 min-w-0 min-h-[34px] rounded-lg border border-[var(--faij-accent-border)] bg-[var(--faij-bg)] px-2 text-xs font-medium focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save chat name"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-[var(--faij-surface)]"
                        >
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          aria-label="Cancel rename"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-[var(--faij-surface)]"
                        >
                          <X className="w-3.5 h-3.5 text-rose-400" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onSelectSession(s.id);
                            if (isMobile) setShowMobileHistory(false);
                          }}
                          className="flex-1 text-left min-w-0 py-0.5"
                        >
                          <div className="text-xs sm:text-sm font-medium truncate">
                            {s.title || 'New Chat'}
                          </div>
                          <div className="text-[11px] text-[var(--faij-text-muted)] truncate mt-0.5 tabular-nums">
                            {s.mode === 'student' ? 'Student' : 'General'} · {s.messages.length} msgs ·{' '}
                            {formatHistoryTime(s.updatedAt)}
                          </div>
                        </button>

                        {isDeleting ? (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSession(s.id);
                                setConfirmDeleteId(null);
                              }}
                              aria-label="Confirm delete chat"
                              title="Confirm delete"
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-red-900/70 border border-red-500/50"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-300" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              aria-label="Cancel delete"
                              title="Cancel"
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-[var(--faij-surface)]"
                            >
                              <X className="w-3.5 h-3.5 text-sky-400" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setRenamingId(s.id);
                                setRenameDraft(s.title || 'New Chat');
                              }}
                              aria-label="Rename chat"
                              title="Rename chat"
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg opacity-80 hover:opacity-100 hover:bg-[var(--faij-surface)] transition-opacity"
                            >
                              <Pencil className="w-3.5 h-3.5 text-sky-400" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(s.id)}
                              aria-label="Delete chat"
                              title="Delete chat"
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg opacity-80 hover:opacity-100 hover:bg-[var(--faij-surface)] transition-opacity"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-full w-full max-w-7xl mx-auto overflow-hidden">
      {/* Desktop Chat History Sidebar */}
      {showDesktopSidebar && (
        <aside className="hidden lg:flex lg:w-72 shrink-0 flex-col border-r border-[var(--faij-border)] bg-[var(--faij-surface)]">
          {renderHistorySidebar(false)}
        </aside>
      )}

      {/* Mobile History Drawer */}
      {showMobileHistory && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setShowMobileHistory(false)}
          />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-[var(--faij-surface)] border-r border-[var(--faij-border)] shadow-xl">
            {renderHistorySidebar(true)}
          </aside>
        </div>
      )}

      {/* Main Chat Panel */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-[var(--faij-bg)]">
        {/* Workspace Toolbar (Menu, New Chat, Mode, Language, Engine & Download) */}
        <div className="px-3 sm:px-5 py-2.5 border-b border-[var(--faij-border)] bg-[var(--faij-surface)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                  setShowDesktopSidebar((v) => !v);
                } else {
                  setShowMobileHistory(true);
                }
              }}
              aria-label="Open Chat History Menu"
              className="min-h-[38px] px-2.5 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] hover:border-[var(--faij-accent-border)] text-xs font-semibold flex items-center gap-1.5"
            >
              <Menu className="w-4 h-4 text-sky-400" />
              <span>History</span>
            </button>

            <button
              type="button"
              onClick={onNewChat}
              aria-label="New Chat"
              className="lg:hidden min-h-[38px] px-2.5 rounded-lg bg-[var(--faij-accent)] text-[var(--faij-accent-fg)] text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-300" />
              <span>New</span>
            </button>

            {/* Student / General Mode Segmented Switch */}
            <div
              role="group"
              aria-label="Chat Mode"
              className="flex items-center p-0.5 rounded-lg bg-[var(--faij-surface-muted)] border border-[var(--faij-border)]"
            >
              <button
                type="button"
                onClick={() => onUpdateSession((p) => ({ ...p, mode: 'general' }))}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  activeSession.mode === 'general'
                    ? 'bg-[var(--faij-surface)] text-[var(--faij-text)] shadow-xs'
                    : 'text-[var(--faij-text-muted)] hover:text-[var(--faij-text)]'
                }`}
              >
                General Mode
              </button>
              <button
                type="button"
                onClick={() => onUpdateSession((p) => ({ ...p, mode: 'student' }))}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  activeSession.mode === 'student'
                    ? 'bg-[var(--faij-surface)] text-[var(--faij-text)] shadow-xs'
                    : 'text-[var(--faij-text-muted)] hover:text-[var(--faij-text)]'
                }`}
              >
                Student Mode
              </button>
            </div>

            {/* Language Selector */}
            <div
              role="group"
              aria-label="Response Language"
              className="flex items-center p-0.5 rounded-lg bg-[var(--faij-surface-muted)] border border-[var(--faij-border)]"
            >
              {LANGUAGE_LABELS.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    onUpdateSession((p) => ({ ...p, language: item.code }));
                    onUpdateSettings({ language: item.code });
                  }}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    activeSession.language === item.code
                      ? 'bg-[var(--faij-accent)] text-[var(--faij-accent-fg)]'
                      : 'text-[var(--faij-text-muted)] hover:text-[var(--faij-text)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {speakingId && (
              <button
                type="button"
                onClick={() => {
                  stopAllSpeech();
                  setSpeakingId(null);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-[var(--faij-text)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                Stop Speaking
              </button>
            )}

            {/* Auto-Speak Voice Reply Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !settings.autoSpeakVoice;
                if (!next) {
                  stopAllSpeech();
                  setSpeakingId(null);
                }
                onUpdateSettings({ autoSpeakVoice: next });
              }}
              title="Toggle automatic spoken answers"
              className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                settings.autoSpeakVoice
                  ? 'border-[var(--faij-accent-border)] bg-[var(--faij-accent-soft)] text-[var(--faij-text)]'
                  : 'border-[var(--faij-border)] bg-[var(--faij-surface-muted)] text-[var(--faij-text-muted)]'
              }`}
            >
              {settings.autoSpeakVoice ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              )}
              {settings.autoSpeakVoice ? 'Speak: ON' : 'Speak: OFF'}
            </button>

            {/* Online / Offline Engine Toggle */}
            <button
              type="button"
              onClick={() => onUpdateSettings({ offlineMode: !settings.offlineMode })}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                effectiveOffline
                  ? 'border-amber-500/50 bg-amber-500/10 text-[var(--faij-text)]'
                  : 'border-[var(--faij-border)] bg-[var(--faij-surface-muted)] text-[var(--faij-text)]'
              }`}
            >
              {effectiveOffline ? 'Offline Engine' : 'Gemini Online'}
            </button>

            {/* Chat Download Menu */}
            <div className="relative">
              <button
                type="button"
                disabled={activeSession.messages.length === 0}
                onClick={() => setDownloadMenuOpen((v) => !v)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface)] hover:bg-[var(--faij-surface-muted)] disabled:opacity-40 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-violet-400" />
                Download
              </button>
              {downloadMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-44 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface)] shadow-lg py-1 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      downloadChatSession(activeSession, 'txt');
                      setDownloadMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--faij-surface-muted)]"
                  >
                    Download as Text (.txt)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadChatSession(activeSession, 'md');
                      setDownloadMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--faij-surface-muted)]"
                  >
                    Download as Markdown (.md)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Message Thread */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 sm:px-6 py-5 space-y-5">
          {activeSession.messages.length === 0 ? (
            <div className="max-w-3xl mx-auto py-4 space-y-6">
              <div className="rounded-2xl overflow-hidden border border-[var(--faij-border)] bg-[var(--faij-surface)] grid md:grid-cols-5 items-stretch">
                <div className="md:col-span-3 p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--faij-text-muted)]">
                      {effectiveOffline ? 'Offline Engine Active' : 'Gemini Cloud Assistant'} ·{' '}
                      {activeSession.mode === 'student' ? 'Student Mode' : 'General Mode'}
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
                      Ask anything in Hindi, Hinglish, English, or Urdu.
                    </h1>
                    <p className="text-sm text-[var(--faij-text-muted)] leading-relaxed">
                      Direct answers for science, math, school study, writing, translations, and uploaded textbook or document photos.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-[var(--faij-text-muted)]">
                    <span>Voice Input &amp; Output</span>
                    <span aria-hidden="true">·</span>
                    <span>Photo Analysis</span>
                    <span aria-hidden="true">·</span>
                    <span>Chat Export</span>
                  </div>
                </div>
                <div className="md:col-span-2 min-h-[160px] bg-[var(--faij-surface-muted)] relative">
                  {!heroImgError ? (
                    <img
                      src="/src/assets/images/faij_study_desk_1796490518026.jpg"
                      alt="FAIJ HELP AI study desk"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-sm font-medium text-[var(--faij-text-muted)]">
                      FAIJ HELP AI
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-medium text-[var(--faij-text-muted)]">
                  Try a quick question
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {QUICK_TEST_PROMPTS.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => void handleSend(q.label, q.mode)}
                      className="min-h-[48px] text-left px-4 py-3 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface)] hover:border-[var(--faij-accent-border)] hover:bg-[var(--faij-accent-soft)]/40 transition-colors text-sm font-medium"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-4">
              {activeSession.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isRtl = activeSession.language === 'ur' && !isUser;
                const isEditingThis = isUser && editingMsgId === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`${
                        isEditingThis ? 'w-full sm:max-w-[82%]' : 'max-w-[92%] sm:max-w-[82%]'
                      } rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-[var(--faij-accent)] text-[var(--faij-accent-fg)]'
                          : msg.error
                            ? 'bg-red-500/10 border border-red-500/40 text-[var(--faij-text)]'
                            : 'bg-[var(--faij-surface)] border border-[var(--faij-border)]'
                      }`}
                    >
                      {msg.image && (
                        <div className="mb-2.5 overflow-hidden rounded-xl border border-black/10 max-w-xs">
                          <img
                            src={msg.image.data}
                            alt={msg.image.name || 'Attached photo'}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-56 object-contain bg-black/5"
                          />
                        </div>
                      )}

                      {isEditingThis ? (
                        <div className="space-y-2.5">
                          <textarea
                            rows={3}
                            autoFocus
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void handleSaveEdit(msg.id);
                              } else if (e.key === 'Escape') {
                                setEditingMsgId(null);
                                setEditingText('');
                              }
                            }}
                            className="w-full rounded-xl border border-[var(--faij-accent-border)] bg-[var(--faij-bg)] text-[var(--faij-text)] p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--faij-accent-border)]"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgId(null);
                                setEditingText('');
                              }}
                              className="min-h-[34px] px-3 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface)] text-[var(--faij-text)] text-xs font-medium"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={!editingText.trim() || isGenerating}
                              onClick={() => void handleSaveEdit(msg.id)}
                              className="min-h-[34px] px-3.5 rounded-lg border border-[var(--faij-accent-border)] bg-[var(--faij-surface-muted)] text-[var(--faij-text)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
                            >
                              <Send className="w-3.5 h-3.5 text-sky-400" />
                              Save &amp; Send
                            </button>
                          </div>
                        </div>
                      ) : msg.text ? (
                        <div className={settings.fontScale === 'large' ? 'text-base' : 'text-[15px]'}>
                          <FormattedText text={msg.text} rtl={isRtl} />
                        </div>
                      ) : (
                        <div className="text-sm text-[var(--faij-text-muted)]">
                          Thinking and writing response...
                        </div>
                      )}
                    </div>

                    {isUser && !isEditingThis && (
                      <div className="flex items-center gap-2.5 mt-1 px-1 text-xs text-[var(--faij-text-muted)]">
                        <span className="tabular-nums">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {msg.edited ? ' · Edited' : ''}
                        </span>
                        <button
                          type="button"
                          disabled={isGenerating}
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditingText(msg.text);
                          }}
                          className="min-h-[30px] px-2 rounded-md hover:bg-[var(--faij-surface-muted)] disabled:opacity-40 flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3 text-sky-400" /> Edit
                        </button>
                      </div>
                    )}

                    {!isUser && msg.text && (
                      <div className="flex items-center gap-3 mt-1.5 px-1 text-xs text-[var(--faij-text-muted)]">
                        <span>
                          {msg.source === 'offline' ? 'Offline Engine' : 'Gemini AI'} ·{' '}
                          <span className="tabular-nums">
                            {new Date(msg.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.text)}
                          className="min-h-[32px] px-2 rounded-md hover:bg-[var(--faij-surface-muted)] flex items-center gap-1"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-sky-400" /> Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSpeak(msg.id, msg.text)}
                          className="min-h-[32px] px-2 rounded-md hover:bg-[var(--faij-surface-muted)] flex items-center gap-1"
                        >
                          {speakingId === msg.id ? (
                            <>
                              <VolumeX className="w-3.5 h-3.5 text-amber-400" /> Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Listen
                            </>
                          )}
                        </button>
                        {msg.error && (
                          <button
                            type="button"
                            onClick={() => {
                              const prevUser = [...activeSession.messages]
                                .reverse()
                                .find((m) => m.role === 'user');
                              if (prevUser) void handleSend(prevUser.text);
                            }}
                            className="min-h-[32px] px-2 rounded-md hover:bg-[var(--faij-surface-muted)] flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-amber-400" /> Retry
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Error Banner */}
        {errorBanner && (
          <div className="mx-3 sm:mx-6 mb-2 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-[var(--faij-text)] flex flex-wrap items-center justify-between gap-2">
            <span className="flex-1 min-w-[200px]">{errorBanner}</span>
            <div className="flex items-center gap-2">
              {errorBanner.includes('माइक्रोफोन') && (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleVoiceInput()}
                    className="min-h-[34px] px-3 rounded-lg bg-[var(--faij-accent)] text-[var(--faij-accent-fg)] font-medium"
                  >
                    Allow Mic / Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => audioFileInputRef.current?.click()}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface)] text-[var(--faij-text)] font-medium"
                  >
                    Upload Audio
                  </button>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface)] text-[var(--faij-text)] font-medium inline-flex items-center"
                  >
                    Open Full Tab
                  </a>
                </>
              )}
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-red-500/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        <input
          ref={audioFileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const reader = new FileReader();
            reader.onloadend = async () => {
              try {
                const res = await fetch('/api/transcribe', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    audioBase64: String(reader.result),
                    mimeType: file.type || 'audio/mp3',
                    language: activeSession.language,
                  }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Audio transcription failed.');
                if (data.text) {
                  setErrorBanner(null);
                  setInput((prev) => (prev ? `${prev} ${data.text}` : data.text));
                }
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : 'Audio upload failed.');
              }
            };
            reader.readAsDataURL(file);
          }}
        />

        {/* Composer Bar */}
        <div className="border-t border-[var(--faij-border)] bg-[var(--faij-surface)] px-3 sm:px-6 py-3">
          <div className="max-w-3xl mx-auto space-y-2">
            {attachment && (
              <div className="inline-flex items-center gap-2.5 p-2 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)]">
                <img
                  src={attachment.data}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-cover"
                />
                <div className="text-xs max-w-[180px] truncate">{attachment.name || 'Attached photo'}</div>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  aria-label="Remove attached photo"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--faij-surface)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImagePick}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload Photo"
                aria-label="Upload Photo"
                className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] hover:bg-[var(--faij-accent-soft)] flex items-center justify-center transition-colors"
              >
                <ImageIcon className="w-5 h-5 text-emerald-400" />
              </button>

              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                title="Take Photo"
                aria-label="Take Photo"
                className="hidden sm:flex min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] hover:bg-[var(--faij-accent-soft)] items-center justify-center transition-colors"
              >
                <Camera className="w-5 h-5 text-amber-400" />
              </button>

              <button
                type="button"
                onClick={() => void toggleVoiceInput()}
                title={isListening ? 'Stop Listening' : 'Voice Input'}
                aria-label={isListening ? 'Stop Listening' : 'Voice Input'}
                className={`min-h-[44px] min-w-[44px] shrink-0 rounded-xl border flex items-center justify-center transition-colors ${
                  isListening
                    ? 'border-red-500 bg-red-900/70 text-[var(--faij-accent-fg)]'
                    : 'border-[var(--faij-border)] bg-[var(--faij-surface-muted)] hover:bg-[var(--faij-accent-soft)]'
                }`}
              >
                {isListening ? <MicOff className="w-5 h-5 text-rose-400" /> : <Mic className="w-5 h-5 text-cyan-400" />}
              </button>

              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  isListening
                    ? 'Listening... speak now'
                    : activeSession.language === 'hi'
                      ? 'अपना सवाल पूछें या फ़ोटो अपलोड करें...'
                      : activeSession.language === 'ur'
                        ? 'اپنا سوال پوچھیں یا تصویر اپ لوڈ کریں...'
                        : 'Ask anything or attach a photo...'
                }
                className="flex-1 min-h-[44px] max-h-36 resize-none rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3.5 py-2.5 text-sm placeholder:text-[var(--faij-text-muted)]/75 focus:outline-none focus:ring-2 focus:ring-[var(--faij-accent-border)]"
              />

              {isGenerating ? (
                <button
                  type="button"
                  onClick={stopGeneration}
                  aria-label="Stop generating"
                  className="min-h-[44px] px-4 rounded-xl bg-red-900/80 border border-red-500/50 text-[var(--faij-accent-fg)] text-sm font-medium flex items-center gap-1.5 shrink-0"
                >
                  <Square className="w-4 h-4 fill-current text-rose-400" />
                  <span className="hidden sm:inline">Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!input.trim() && !attachment}
                  onClick={() => void handleSend()}
                  aria-label="Send message"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-40 text-[var(--faij-accent-fg)] text-sm font-medium flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Send className="w-4 h-4 text-sky-300" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
