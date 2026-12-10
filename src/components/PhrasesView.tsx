import React, { useState } from 'react';
import { RefreshCw, Volume2 } from 'lucide-react';
import { BUILTIN_DAILY_PHRASES, PHRASE_CATEGORIES } from '../data/dailyPhrases';
import type { AppSettings, DailyPhrase } from '../types/app';
import { speakText } from '../utils/voice';

interface PhrasesViewProps {
  settings: AppSettings;
  isOnline: boolean;
}

export const PhrasesView: React.FC<PhrasesViewProps> = ({ settings, isOnline }) => {
  const [category, setCategory] = useState<string>(PHRASE_CATEGORIES[0]);
  const [customPhrases, setCustomPhrases] = useState<Record<string, DailyPhrase[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveOffline = settings.offlineMode || !isOnline;
  const phrases = customPhrases[category] || BUILTIN_DAILY_PHRASES[category] || [];

  const handleGenerateFresh = async () => {
    if (effectiveOffline) {
      setError('Turn on Online Gemini Mode to generate fresh daily phrases.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/tools/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool: 'phrases',
          payload: { category },
          language: settings.language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load fresh phrases.');
      if (Array.isArray(data.result) && data.result.length > 0) {
        setCustomPhrases((prev) => ({ ...prev, [category]: data.result }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh phrases.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 py-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Daily Phrases</h1>
            <p className="text-sm text-[var(--faij-text-muted)]">
              Everyday English, Hindi, Hinglish, and Urdu phrases with audio pronunciation. Works offline too.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerateFresh()}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-xs font-semibold flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 text-amber-300 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Generating...' : 'Generate New Phrases'}
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {PHRASE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                setError(null);
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs whitespace-nowrap border transition-colors ${
                category === cat
                  ? 'bg-[var(--faij-accent-soft)] border-[var(--faij-accent-border)] text-[var(--faij-text)] font-semibold'
                  : 'bg-[var(--faij-surface)] border-[var(--faij-border)] text-[var(--faij-text-muted)] font-medium'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-[var(--faij-text)]">
            {error}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3.5">
          {phrases.map((p, idx) => (
            <div
              key={`${p.english}_${idx}`}
              className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-base font-semibold leading-snug">{p.english}</div>
                <button
                  type="button"
                  onClick={() => void speakText(p.english, 'en', settings.voiceEngine)}
                  aria-label="Listen English"
                  className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--faij-border)] flex items-center justify-center shrink-0 hover:bg-[var(--faij-surface-muted)]"
                >
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                </button>
              </div>
              <div className="text-sm font-semibold text-[var(--faij-text)]">{p.hindi}</div>
              <div className="text-xs text-[var(--faij-text-muted)]">{p.pronunciation}</div>
              <div dir="rtl" className="text-sm text-[var(--faij-text)] pt-1 border-t border-[var(--faij-border)]">
                {p.urdu}
              </div>
              <div className="text-xs text-[var(--faij-text-muted)]">
                Example: {p.example}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
