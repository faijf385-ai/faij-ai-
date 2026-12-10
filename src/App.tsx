import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Grid,
  MessageSquare,
  Mic,
  Plus,
  Settings as SettingsIcon,
} from 'lucide-react';
import { ChatView } from './components/ChatView';
import { PhrasesView } from './components/PhrasesView';
import { SettingsView } from './components/SettingsView';
import { ToolsHubView } from './components/ToolsHubView';
import { VoiceAssistantView } from './components/VoiceAssistantView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  AppSettings,
  ChatSession,
  NavTab,
  ToolId,
} from './types/app';
import { stopAllSpeech } from './utils/voice';

const STORAGE_SESSIONS_KEY = 'faij_help_ai_sessions_v2';
const STORAGE_ACTIVE_ID_KEY = 'faij_help_ai_active_session_v2';
const STORAGE_SETTINGS_KEY = 'faij_help_ai_settings_v2';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  language: 'hi',
  defaultMode: 'general',
  voiceEngine: 'browser',
  autoSpeakVoice: true,
  offlineMode: false,
  fontScale: 'normal',
};

function createFreshSession(settings: AppSettings): ChatSession {
  const now = Date.now();
  return {
    id: `chat_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Chat',
    mode: settings.defaultMode,
    language: settings.language,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadInitialSessions(settings: AppSettings): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
    if (!raw) return [createFreshSession(settings)];
    const parsed = JSON.parse(raw) as ChatSession[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return [...parsed].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    return [createFreshSession(settings)];
  } catch {
    return [createFreshSession(settings)];
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [settings, setSettings] = useState<AppSettings>(() => loadInitialSettings());
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadInitialSessions(settings));
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
      if (savedId) return savedId;
    } catch {
      // ignore
    }
    return sessions[0]?.id || '';
  });

  const [activeTab, setActiveTab] = useState<NavTab>('chat');
  const [activeTool, setActiveTool] = useState<ToolId>('study');

  // Sync theme to <html> element
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Persist chat sessions safely (only trimming older image attachments if storage quota is tight)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions));
    } catch {
      try {
        const cloned: ChatSession[] = sessions.map((s) => ({
          ...s,
          messages: s.messages.map((m) => ({ ...m })),
        }));
        // Strip images from oldest sessions first while preserving all text messages
        for (let i = cloned.length - 1; i >= 0; i--) {
          cloned[i].messages = cloned[i].messages.map((m) => ({ ...m, image: undefined }));
          try {
            localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(cloned));
            return;
          } catch {
            // continue stripping older images
          }
        }
      } catch {
        // ignore storage restrictions
      }
    }
  }, [sessions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_ID_KEY, activeSessionId);
    } catch {
      // ignore
    }
  }, [activeSessionId]);

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) || sessions[0];
  }, [sessions, activeSessionId]);

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleNewChat = () => {
    stopAllSpeech();
    if (activeSession && activeSession.messages.length === 0) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? { ...s, mode: settings.defaultMode, language: settings.language, updatedAt: Date.now() }
            : s
        )
      );
      setActiveTab('chat');
      return;
    }
    const fresh = createFreshSession(settings);
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveTab('chat');
  };

  const handleDeleteSession = (id: string) => {
    if (id === activeSessionId) {
      stopAllSpeech();
    }
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (filtered.length === 0) {
        const fresh = createFreshSession(settings);
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        setActiveSessionId(filtered[0].id);
      }
      return filtered;
    });
  };

  const handleRenameSession = (id: string, nextTitle: string) => {
    const clean = nextTitle.trim();
    if (!clean) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: clean.slice(0, 80), customTitle: true } : s))
    );
  };

  const handleUpdateSessionById = (sessionId: string, updater: (prev: ChatSession) => ChatSession) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? updater(s) : s))
    );
  };

  const handleUpdateActiveSession = (updater: (prev: ChatSession) => ChatSession) => {
    if (!activeSession) return;
    handleUpdateSessionById(activeSession.id, updater);
  };

  const handleClearAllHistory = () => {
    stopAllSpeech();
    const fresh = createFreshSession(settings);
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
  };

  const handleSelectTab = (tab: NavTab) => {
    if (tab !== activeTab) {
      stopAllSpeech();
    }
    setActiveTab(tab);
  };

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
  }> = [
    { id: 'chat', label: 'Chat', icon: MessageSquare, iconColor: 'text-sky-400' },
    { id: 'voice', label: 'Voice', icon: Mic, iconColor: 'text-rose-400' },
    { id: 'tools', label: 'Tools', icon: Grid, iconColor: 'text-emerald-400' },
    { id: 'phrases', label: 'Phrases', icon: BookOpen, iconColor: 'text-amber-400' },
    { id: 'settings', label: 'Settings', icon: SettingsIcon, iconColor: 'text-violet-400' },
  ];

  return (
    <div className="h-[100dvh] flex flex-col bg-[var(--faij-bg)] text-[var(--faij-text)] overflow-hidden">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="h-12 md:h-14 shrink-0 px-4 sm:px-6 border-b border-[var(--faij-border)] bg-[var(--faij-surface)] flex items-center justify-between gap-8 z-30">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className="font-display text-base md:text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 text-left text-[var(--faij-text)]"
        >
          FAIJ HELP AI
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  active
                    ? 'border-[var(--faij-accent-border)] text-[var(--faij-text)] font-semibold'
                    : 'border-transparent text-[var(--faij-text-muted)] hover:text-[var(--faij-text)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleNewChat}
            className="min-h-[36px] md:min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] text-[var(--faij-accent-fg)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden pb-14 md:pb-0">
        {activeTab === 'chat' && activeSession && (
          <ChatView
            sessions={sessions}
            activeSession={activeSession}
            settings={settings}
            isOnline={isOnline}
            onSelectSession={(id) => {
              stopAllSpeech();
              setActiveSessionId(id);
              setActiveTab('chat');
            }}
            onNewChat={handleNewChat}
            onDeleteSession={handleDeleteSession}
            onRenameSession={handleRenameSession}
            onUpdateSession={handleUpdateActiveSession}
            onUpdateSessionById={handleUpdateSessionById}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

        {activeTab === 'voice' && (
          <VoiceAssistantView
            settings={settings}
            isOnline={isOnline}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

        {activeTab === 'tools' && (
          <ToolsHubView
            settings={settings}
            isOnline={isOnline}
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

        {activeTab === 'phrases' && (
          <PhrasesView settings={settings} isOnline={isOnline} />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            isOnline={isOnline}
            sessionCount={sessions.length}
            onUpdateSettings={handleUpdateSettings}
            onClearAllHistory={handleClearAllHistory}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-[var(--faij-surface)]/95 backdrop-blur-md border-t border-[var(--faij-border)] grid grid-cols-5 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[var(--faij-text)] font-semibold' : 'text-[var(--faij-text-muted)] font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 ${item.iconColor}`} />
              <span className="text-[10px] tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
