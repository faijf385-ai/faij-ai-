import React, { useState } from 'react';
import { Check, Download, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import type { AppSettings, ChatMode, LanguageCode, ThemeId, VoiceEngine } from '../types/app';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SettingsViewProps {
  settings: AppSettings;
  isOnline: boolean;
  sessionCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onClearAllHistory: () => void;
}

const THEME_OPTIONS: Array<{ id: ThemeId; name: string; swatch: string; desc: string }> = [
  { id: 'emerald', name: 'Emerald Light', swatch: '#0D5C46', desc: 'Crisp light surface with emerald accents' },
  { id: 'dark', name: 'Midnight Obsidian', swatch: '#121D1A', desc: 'Low-glare dark mode for night study' },
  { id: 'indigo', name: 'Royal Indigo', swatch: '#2C3E9E', desc: 'Cool scholarly indigo palette' },
  { id: 'sand', name: 'Warm Sand', swatch: '#9A4A1F', desc: 'Paper-toned warm reading theme' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  isOnline,
  sessionCount,
  onUpdateSettings,
  onClearAllHistory,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [confirmClear, setConfirmClear] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 py-6">
      <div className="max-w-3xl mx-auto space-y-6 pb-10">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings &amp; App Install</h1>
          <p className="text-sm text-[var(--faij-text-muted)]">
            Customize themes, language, voice engine, offline mode, and Android/PWA installation.
          </p>
        </div>

        {/* Theme Options */}
        <section className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-3">
          <h2 className="text-sm font-semibold">Theme Options</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {THEME_OPTIONS.map((t) => {
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: t.id })}
                  className={`min-h-[60px] p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                    active
                      ? 'border-[var(--faij-accent-border)] bg-[var(--faij-accent-soft)]/50'
                      : 'border-[var(--faij-border)] bg-[var(--faij-bg)] hover:border-[var(--faij-accent-border)]'
                  }`}
                >
                  <span
                    className="w-8 h-8 rounded-lg shrink-0 border border-black/15 flex items-center justify-center text-sky-300"
                    style={{ backgroundColor: t.swatch }}
                  >
                    {active && <Check className="w-4 h-4" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{t.name}</div>
                    <div className="text-xs text-[var(--faij-text-muted)] truncate">{t.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Language & AI Mode Preferences */}
        <section className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
          <h2 className="text-sm font-semibold">Language, Mode &amp; Voice</h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1.5">
                Primary Language
              </label>
              <select
                value={settings.language}
                onChange={(e) => onUpdateSettings({ language: e.target.value as LanguageCode })}
                className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
              >
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="hinglish">Hinglish</option>
                <option value="en">English</option>
                <option value="ur">Urdu (اردو)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1.5">
                Default Assistant Mode
              </label>
              <select
                value={settings.defaultMode}
                onChange={(e) => onUpdateSettings({ defaultMode: e.target.value as ChatMode })}
                className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
              >
                <option value="general">General Mode (Direct Answers)</option>
                <option value="student">Student Mode (Step-by-Step Study)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1.5">
                Voice Output Engine
              </label>
              <select
                value={settings.voiceEngine}
                onChange={(e) => onUpdateSettings({ voiceEngine: e.target.value as VoiceEngine })}
                className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
              >
                <option value="browser">Instant Device Speech (Fast)</option>
                <option value="gemini">Gemini Neural Voice (Natural WAV)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1.5">
                Reading Size
              </label>
              <select
                value={settings.fontScale}
                onChange={(e) =>
                  onUpdateSettings({ fontScale: e.target.value as 'normal' | 'large' })
                }
                className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
              >
                <option value="normal">Standard</option>
                <option value="large">Large Text</option>
              </select>
            </div>
          </div>

          <div className="pt-2 space-y-2.5 border-t border-[var(--faij-border)]">
            <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
              <div>
                <div className="text-sm font-medium">Auto-Speak Chat Replies</div>
                <div className="text-xs text-[var(--faij-text-muted)]">
                  Automatically read assistant replies aloud in Chat.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSpeakVoice}
                onChange={(e) => onUpdateSettings({ autoSpeakVoice: e.target.checked })}
                className="w-5 h-5 accent-[var(--faij-accent)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
              <div>
                <div className="text-sm font-medium">Offline Engine Mode</div>
                <div className="text-xs text-[var(--faij-text-muted)]">
                  Network status: {isOnline ? 'Connected' : 'Offline'}. Use local math, calculator, phrases, and offline reference notes.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.offlineMode}
                onChange={(e) => onUpdateSettings({ offlineMode: e.target.checked })}
                className="w-5 h-5 accent-[var(--faij-accent)]"
              />
            </label>
          </div>
        </section>

        {/* Android Install (PWA WebAPK + Capacitor Build Bundle) */}
        <section className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">Install on Android &amp; Export APK Setup</h2>
              <p className="text-xs text-[var(--faij-text-muted)] leading-relaxed">
                Install FAIJ HELP AI directly onto Android Chrome as a standalone WebAPK app, or download the Capacitor Android Studio configuration to compile a signed native APK on your computer. (This cloud sandbox runs Node.js and does not include the Android SDK/Gradle compiler to build a binary .apk directly.)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isInstalled ? (
              <div className="min-h-[44px] px-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[var(--faij-text)] text-xs font-semibold flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400" />
                Installed as Standalone App
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] text-[var(--faij-accent-fg)] text-xs font-semibold flex items-center gap-2"
              >
                <Download className="w-4 h-4 text-emerald-300" />
                Install App on Device (WebAPK)
              </button>
            ) : isIOS ? (
              <button
                type="button"
                onClick={() => setShowIosGuide((v) => !v)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--faij-accent)] text-[var(--faij-accent-fg)] text-xs font-semibold"
              >
                Install on iPhone / iPad
              </button>
            ) : (
              <div className="text-xs text-[var(--faij-text-muted)]">
                Open in Android Chrome and tap <strong>Add to Home screen / Install app</strong> in the browser menu.
              </div>
            )}

            <a
              href="/api/android-package"
              download="faij-help-ai-android-setup.json"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] hover:border-[var(--faij-accent-border)] text-[var(--faij-text)] text-xs font-semibold flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-amber-400" />
              Download Android APK Build Config
            </a>

            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] hover:border-[var(--faij-accent-border)] text-[var(--faij-text)] text-xs font-semibold flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-sky-400" />
              Privacy Policy (Play Store)
            </a>
          </div>

          {showIosGuide && (
            <div className="p-3.5 rounded-xl bg-[var(--faij-surface-muted)] text-xs space-y-1">
              <div>1. Tap the <strong>Share</strong> icon in Safari.</div>
              <div>2. Scroll down and choose <strong>Add to Home Screen</strong>.</div>
            </div>
          )}
        </section>

        {/* Storage & History */}
        <section className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">Saved Chat Sessions ({sessionCount})</div>
            <div className="text-xs text-[var(--faij-text-muted)]">
              Stored locally on your device for offline reading and export.
            </div>
          </div>
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[40px] px-4 rounded-xl border border-red-500/40 text-[var(--faij-text)] text-xs font-semibold flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              Clear Chat History
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearAllHistory();
                  setConfirmClear(false);
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-red-900/80 border border-red-500/50 text-[var(--faij-accent-fg)] text-xs font-semibold"
              >
                Confirm Delete All
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[40px] px-3.5 rounded-xl border border-[var(--faij-border)] text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
