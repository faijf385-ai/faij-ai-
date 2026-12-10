import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Briefcase,
  Calculator,
  Check,
  Copy,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Languages,
  PenTool,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ImageAttachment,
  ImageStudioResult,
  StudyResult,
  ToolId,
} from '../types/app';
import { FormattedText } from './FormattedText';
import { compressImageFile, downloadTextFile } from '../utils/imageUtils';
import { evaluateMathExpression } from '../utils/offlineEngine';
import { speakText, stopAllSpeech } from '../utils/voice';

interface ToolsHubViewProps {
  settings: AppSettings;
  isOnline: boolean;
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  onUpdateSettings?: (patch: Partial<AppSettings>) => void;
}

const TOOL_LIST: Array<{
  id: ToolId;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
}> = [
  { id: 'study', label: 'Study AI', desc: 'Notes, formulas & quizzes', icon: BookOpen, iconColor: 'text-emerald-400' },
  { id: 'creator', label: 'Creator AI', desc: 'Scripts, hooks & captions', icon: Sparkles, iconColor: 'text-amber-400' },
  { id: 'image', label: 'Image AI', desc: 'Photo analysis & SVG studio', icon: ImageIcon, iconColor: 'text-cyan-400' },
  { id: 'video', label: 'Video AI', desc: 'Storyboards & video scripts', icon: Film, iconColor: 'text-rose-400' },
  { id: 'writing', label: 'Writing AI', desc: 'Essays, letters & poems', icon: PenTool, iconColor: 'text-violet-400' },
  { id: 'business', label: 'Business AI', desc: 'Plans, pitches & marketing', icon: Briefcase, iconColor: 'text-teal-400' },
  { id: 'calculator', label: 'Calculator', desc: 'Scientific & AI step solver', icon: Calculator, iconColor: 'text-sky-400' },
  { id: 'translate', label: 'Translation AI', desc: 'Hindi, English, Urdu & more', icon: Languages, iconColor: 'text-indigo-400' },
  { id: 'summarize', label: 'Summarize', desc: 'Condense notes & articles', icon: FileText, iconColor: 'text-orange-400' },
];

export const ToolsHubView: React.FC<ToolsHubViewProps> = ({
  settings,
  isOnline,
  activeTool,
  onSelectTool,
  onUpdateSettings,
}) => {
  const effectiveOffline = settings.offlineMode || !isOnline;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  // Study AI state
  const [studySubject, setStudySubject] = useState('Science');
  const [studyLevel, setStudyLevel] = useState('Class 10 / High School');
  const [studyTopic, setStudyTopic] = useState('');
  const [studyImage, setStudyImage] = useState<ImageAttachment | null>(null);
  const [studyResult, setStudyResult] = useState<StudyResult | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  // Creator AI state
  const [creatorPlatform, setCreatorPlatform] = useState('YouTube Video');
  const [creatorTone, setCreatorTone] = useState('Engaging & Clear');
  const [creatorTopic, setCreatorTopic] = useState('');
  const [creatorOutput, setCreatorOutput] = useState('');

  // Image AI state
  const [imageTab, setImageTab] = useState<'analyze' | 'studio'>('analyze');
  const [analyzeImage, setAnalyzeImage] = useState<ImageAttachment | null>(null);
  const [analyzeQuestion, setAnalyzeQuestion] = useState('');
  const [analyzeOutput, setAnalyzeOutput] = useState('');
  const [studioPrompt, setStudioPrompt] = useState('');
  const [studioStyle, setStudioStyle] = useState('Minimalist Editorial Poster');
  const [studioResult, setStudioResult] = useState<ImageStudioResult | null>(null);

  // Video AI state
  const [videoPlatform, setVideoPlatform] = useState('YouTube Shorts / Reels');
  const [videoDuration, setVideoDuration] = useState('60 seconds');
  const [videoConcept, setVideoConcept] = useState('');
  const [videoOutput, setVideoOutput] = useState('');

  // Writing AI state
  const [writingFormat, setWritingFormat] = useState('Essay');
  const [writingTopic, setWritingTopic] = useState('');
  const [writingOutput, setWritingOutput] = useState('');

  // Business AI state
  const [businessTask, setBusinessTask] = useState('Marketing Plan');
  const [businessDetails, setBusinessDetails] = useState('');
  const [businessOutput, setBusinessOutput] = useState('');

  // Calculator state
  const [calcExpr, setCalcExpr] = useState('');
  const [calcResult, setCalcResult] = useState('0');
  const [calcHistory, setCalcHistory] = useState<Array<{ expr: string; res: string }>>([]);
  const [calcAiExplain, setCalcAiExplain] = useState('');

  // Translate AI state
  const [transFrom, setTransFrom] = useState('Auto-Detect');
  const [transTo, setTransTo] = useState('Hindi');
  const [transTone, setTransTone] = useState('Natural');
  const [transText, setTransText] = useState('');
  const [transOutput, setTransOutput] = useState('');

  // Summarize AI state
  const [sumLength, setSumLength] = useState('Medium');
  const [sumText, setSumText] = useState('');
  const [sumOutput, setSumOutput] = useState('');

  const studyFileRef = useRef<HTMLInputElement | null>(null);
  const analyzeFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      stopAllSpeech();
    };
  }, []);

  const copyValue = async (key: string, val: string) => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
        copied = true;
      }
    } catch {
      // fall through to textarea fallback
    }
    if (!copied) {
      try {
        const el = document.createElement('textarea');
        el.value = val;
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
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    }
  };

  const toggleSpeakTool = (keyId: string, textToSpeak: string) => {
    if (speakingKey === keyId) {
      stopAllSpeech();
      setSpeakingKey(null);
      return;
    }
    if (!textToSpeak.trim()) return;
    setSpeakingKey(keyId);
    void speakText(
      textToSpeak,
      settings.language,
      settings.voiceEngine,
      () => setSpeakingKey(null),
      () => setSpeakingKey(null)
    );
  };

  const autoSpeakTool = (keyId: string, textToSpeak: string) => {
    if (!settings.autoSpeakVoice || !textToSpeak.trim()) return;
    setSpeakingKey(keyId);
    void speakText(
      textToSpeak,
      settings.language,
      settings.voiceEngine,
      () => setSpeakingKey(null),
      () => setSpeakingKey(null)
    );
  };

  const callToolApi = async (
    tool: string,
    payload: Record<string, string>,
    image?: ImageAttachment | null
  ) => {
    if (effectiveOffline) {
      throw new Error('This AI tool requires Online Gemini Mode. Turn off Offline Mode in Chat or Settings.');
    }
    const res = await fetch('/api/tools/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tool,
        payload,
        language: settings.language,
        image: image ? { mimeType: image.mimeType, data: image.data } : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Tool execution failed.');
    return data;
  };

  const runStudy = async () => {
    stopAllSpeech();
    setSpeakingKey(null);
    setError(null);
    setLoading(true);
    setQuizAnswers({});
    try {
      const data = await callToolApi(
        'study',
        { subject: studySubject, level: studyLevel, topic: studyTopic },
        studyImage
      );
      const parsed = data.result as StudyResult;
      setStudyResult(parsed);
      autoSpeakTool('study', `${parsed.title || ''}. ${parsed.explanation || ''}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Study AI failed.');
    } finally {
      setLoading(false);
    }
  };

  const runTextTool = async (
    tool: string,
    payload: Record<string, string>,
    setter: (v: string) => void,
    image?: ImageAttachment | null
  ) => {
    stopAllSpeech();
    setSpeakingKey(null);
    setError(null);
    setLoading(true);
    try {
      const data = await callToolApi(tool, payload, image);
      const out = data.text || '';
      setter(out);
      autoSpeakTool(tool, out);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setLoading(false);
    }
  };

  const runImageStudio = async () => {
    stopAllSpeech();
    setSpeakingKey(null);
    setError(null);
    setLoading(true);
    try {
      const data = await callToolApi('image-studio', {
        prompt: studioPrompt,
        style: studioStyle,
      });
      const parsed = data.result as ImageStudioResult;
      setStudioResult(parsed);
      autoSpeakTool('studio-prompt', `${parsed.title || ''}. ${parsed.detailedPrompt || ''}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image Studio failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCalcEvaluate = (customExpr?: string) => {
    const target = (customExpr ?? calcExpr).trim();
    if (!target) return;
    const evaluated = evaluateMathExpression(target);
    if (evaluated.ok) {
      setCalcResult(evaluated.formatted);
      setCalcHistory((prev) => [{ expr: target, res: evaluated.formatted }, ...prev.slice(0, 9)]);
      setError(null);
    } else {
      setError(evaluated.error);
    }
  };

  const handleCalcExplainWithAi = async () => {
    const target = calcExpr.trim() || calcHistory[0]?.expr;
    if (!target) return;
    stopAllSpeech();
    setSpeakingKey(null);
    setError(null);
    setLoading(true);
    try {
      if (effectiveOffline) {
        const res = evaluateMathExpression(target);
        const msg = res.ok ? `${target} = ${res.formatted} (Offline evaluation)` : res.error;
        setCalcAiExplain(msg);
        if (res.ok) autoSpeakTool('calc-explain', msg);
        return;
      }
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Solve and explain step by step: ${target}`,
          mode: 'student',
          language: settings.language,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not explain calculation.');
      setCalcAiExplain(data.text);
      autoSpeakTool('calc-explain', data.text || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI explanation failed.');
    } finally {
      setLoading(false);
    }
  };

  const calcButtons = [
    'C', '⌫', '(', ')',
    'sqrt(', '^', '%', '÷',
    '7', '8', '9', '×',
    '4', '5', '6', '-',
    '1', '2', '3', '+',
    '0', '.', 'pi', '=',
  ];

  const onCalcKey = (key: string) => {
    setError(null);
    if (key === 'C') {
      setCalcExpr('');
      setCalcResult('0');
      return;
    }
    if (key === '⌫') {
      setCalcExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '=') {
      handleCalcEvaluate();
      return;
    }
    setCalcExpr((prev) => prev + key);
  };

  const renderOutputCard = (title: string, text: string, keyId: string) => {
    if (!text) return null;
    const isSpeakingThis = speakingKey === keyId;
    return (
      <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--faij-border)] pb-2.5">
          <span className="text-sm font-semibold">{title}</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => toggleSpeakTool(keyId, text)}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1 hover:bg-[var(--faij-surface-muted)]"
            >
              {isSpeakingThis ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-amber-400" /> Stop
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Listen
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void copyValue(keyId, text)}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1 hover:bg-[var(--faij-surface-muted)]"
            >
              {copiedKey === keyId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
              {copiedKey === keyId ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(`faij-${keyId}.txt`, '\uFEFF' + text)}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1 hover:bg-[var(--faij-surface-muted)]"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" /> Save
            </button>
          </div>
        </div>
        <div className="text-sm">
          <FormattedText text={text} rtl={settings.language === 'ur'} />
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col lg:flex-row h-full w-full max-w-7xl mx-auto overflow-hidden">
      {/* Tool Selector (Horizontal scrollable bar on mobile, vertical rail on desktop) */}
      <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--faij-border)] bg-[var(--faij-surface)]">
        <div className="flex lg:flex-col gap-1.5 p-2.5 overflow-x-auto lg:overflow-y-auto lg:h-full">
          {TOOL_LIST.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  stopAllSpeech();
                  setSpeakingKey(null);
                  onSelectTool(tool.id);
                  setError(null);
                }}
                className={`min-h-[44px] shrink-0 flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-colors ${
                  active
                    ? 'bg-[var(--faij-accent)] text-[var(--faij-accent-fg)]'
                    : 'hover:bg-[var(--faij-surface-muted)] text-[var(--faij-text)]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${tool.iconColor}`} />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold whitespace-nowrap">{tool.label}</div>
                  <div
                    className={`hidden lg:block text-[11px] truncate ${
                      active ? 'opacity-90' : 'text-[var(--faij-text-muted)]'
                    }`}
                  >
                    {tool.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Active Tool Workspace */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-[var(--faij-bg)]">
        <div className="max-w-3xl mx-auto space-y-5">
          {/* Voice Reply Controls for Tools */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {speakingKey && (
              <button
                type="button"
                onClick={() => {
                  stopAllSpeech();
                  setSpeakingKey(null);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-[var(--faij-text)] text-xs font-semibold flex items-center gap-1.5"
              >
                <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                Stop Speaking
              </button>
            )}
            {onUpdateSettings && (
              <button
                type="button"
                onClick={() => {
                  const next = !settings.autoSpeakVoice;
                  if (!next) {
                    stopAllSpeech();
                    setSpeakingKey(null);
                  }
                  onUpdateSettings({ autoSpeakVoice: next });
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  settings.autoSpeakVoice
                    ? 'border-[var(--faij-accent-border)] bg-[var(--faij-accent-soft)] text-[var(--faij-text)]'
                    : 'border-[var(--faij-border)] bg-[var(--faij-surface)] text-[var(--faij-text-muted)]'
                }`}
              >
                {settings.autoSpeakVoice ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                )}
                {settings.autoSpeakVoice ? 'Tools Speak: ON' : 'Tools Speak: OFF'}
              </button>
            )}
          </div>

          {error && (
            <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-[var(--faij-text)] flex items-center justify-between gap-2">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)}>
                <X className="w-4 h-4 text-rose-400" />
              </button>
            </div>
          )}

          {/* 1. STUDY AI */}
          {activeTool === 'study' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Study AI</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Step-by-step explanations, formulas, notes, and practice quizzes from text or textbook photos.
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-4 sm:p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1">Subject</label>
                    <select
                      value={studySubject}
                      onChange={(e) => setStudySubject(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                    >
                      <option>Science</option>
                      <option>Mathematics</option>
                      <option>Physics</option>
                      <option>Chemistry</option>
                      <option>Biology</option>
                      <option>History &amp; GK</option>
                      <option>Computer Science</option>
                      <option>Hindi / English Grammar</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1">Class / Level</label>
                    <input
                      type="text"
                      value={studyLevel}
                      onChange={(e) => setStudyLevel(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1">
                    Topic or Question
                  </label>
                  <textarea
                    rows={3}
                    value={studyTopic}
                    onChange={(e) => setStudyTopic(e.target.value)}
                    placeholder="e.g., प्रकाश संश्लेषण क्या है? / Explain Ohm's Law with numerical example..."
                    className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <input
                      ref={studyFileRef}
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) setStudyImage(await compressImageFile(f));
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => studyFileRef.current?.click()}
                      className="min-h-[44px] px-3.5 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] text-xs font-medium flex items-center gap-2"
                    >
                      <Upload className="w-4 h-4 text-emerald-400" />
                      {studyImage ? 'Change Textbook Photo' : 'Attach Textbook Photo'}
                    </button>
                    {studyImage && (
                      <button
                        type="button"
                        onClick={() => setStudyImage(null)}
                        className="text-xs font-medium text-[var(--faij-text-muted)] hover:text-[var(--faij-text)] hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void runStudy()}
                    className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                  >
                    {loading ? 'Preparing Lesson...' : 'Explain & Build Quiz'}
                  </button>
                </div>
              </div>

              {studyResult && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-semibold">{studyResult.title}</h2>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            toggleSpeakTool('study', `${studyResult.title}. ${studyResult.explanation}`)
                          }
                          className="min-h-[36px] px-3 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1.5"
                        >
                          {speakingKey === 'study' ? (
                            <>
                              <VolumeX className="w-3.5 h-3.5 text-amber-400" /> Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Listen
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void copyValue(
                              'study-lesson',
                              `${studyResult.title}\n\n${studyResult.explanation}${
                                studyResult.keyPoints?.length
                                  ? `\n\nKey Points:\n- ${studyResult.keyPoints.join('\n- ')}`
                                  : ''
                              }`
                            )
                          }
                          className="min-h-[36px] px-3 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1.5"
                        >
                          {copiedKey === 'study-lesson' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-sky-400" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="text-sm">
                      <FormattedText text={studyResult.explanation} rtl={settings.language === 'ur'} />
                    </div>

                    {studyResult.keyPoints?.length > 0 && (
                      <div className="pt-3 border-t border-[var(--faij-border)]">
                        <h3 className="text-xs font-semibold text-[var(--faij-text-muted)] mb-2">Key Points</h3>
                        <ul className="space-y-1.5 text-sm list-disc ps-5">
                          {studyResult.keyPoints.map((pt, i) => (
                            <li key={i}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {studyResult.formulasOrRules?.length > 0 && (
                      <div className="pt-3 border-t border-[var(--faij-border)]">
                        <h3 className="text-xs font-semibold text-[var(--faij-text-muted)] mb-2">
                          Formulas &amp; Rules
                        </h3>
                        <div className="space-y-1.5">
                          {studyResult.formulasOrRules.map((f, i) => (
                            <div
                              key={i}
                              className="px-3 py-2 rounded-lg bg-[var(--faij-surface-muted)] font-mono text-xs"
                            >
                              {f}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {studyResult.quiz?.length > 0 && (
                    <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                      <h3 className="text-base font-semibold">Practice Quiz</h3>
                      {studyResult.quiz.map((q, qIdx) => {
                        const picked = quizAnswers[qIdx];
                        return (
                          <div key={qIdx} className="space-y-2 pt-2 border-t border-[var(--faij-border)] first:border-t-0 first:pt-0">
                            <div className="text-sm font-medium">
                              {qIdx + 1}. {q.question}
                            </div>
                            <div className="grid sm:grid-cols-2 gap-2">
                              {q.options.map((opt, oIdx) => {
                                const isPicked = picked === oIdx;
                                const isCorrect = q.correctIndex === oIdx;
                                let cls = 'border-[var(--faij-border)] bg-[var(--faij-bg)]';
                                if (picked !== undefined) {
                                  if (isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-[var(--faij-text)]';
                                  else if (isPicked) cls = 'border-red-500 bg-red-500/15 text-[var(--faij-text)]';
                                }
                                return (
                                  <button
                                    key={oIdx}
                                    type="button"
                                    onClick={() =>
                                      setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                    }
                                    className={`min-h-[42px] text-left px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${cls}`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                            {picked !== undefined && (
                              <p className="text-xs text-[var(--faij-text-muted)]">{q.explanation}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 2. CREATOR AI */}
          {activeTool === 'creator' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Creator AI</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Generate viral hooks, full scripts, captions, and hashtags for your videos and posts.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1">Platform</label>
                    <select
                      value={creatorPlatform}
                      onChange={(e) => setCreatorPlatform(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                    >
                      <option>YouTube Video</option>
                      <option>Instagram Reel</option>
                      <option>YouTube Shorts</option>
                      <option>Podcast Episode</option>
                      <option>Blog Article</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1">Tone</label>
                    <select
                      value={creatorTone}
                      onChange={(e) => setCreatorTone(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                    >
                      <option>Engaging &amp; Clear</option>
                      <option>Educational</option>
                      <option>Motivational</option>
                      <option>Storytelling</option>
                      <option>Professional</option>
                    </select>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={creatorTopic}
                  onChange={(e) => setCreatorTopic(e.target.value)}
                  placeholder="Enter your topic (e.g., Top 5 Study Habits for Board Exams)..."
                  className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void runTextTool(
                      'creator',
                      { platform: creatorPlatform, tone: creatorTone, topic: creatorTopic },
                      setCreatorOutput
                    )
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                >
                  {loading ? 'Writing Script...' : 'Generate Script & Hooks'}
                </button>
              </div>
              {renderOutputCard('Creator Output', creatorOutput, 'creator')}
            </div>
          )}

          {/* 3. IMAGE AI */}
          {activeTool === 'image' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight">Image AI</h1>
                  <p className="text-sm text-[var(--faij-text-muted)]">
                    Analyze photos with Gemini Vision or design downloadable vector posters &amp; prompts.
                  </p>
                </div>
                <div className="flex p-0.5 rounded-lg bg-[var(--faij-surface-muted)] border border-[var(--faij-border)]">
                  <button
                    type="button"
                    onClick={() => setImageTab('analyze')}
                    className={`min-h-[36px] px-3 rounded-md text-xs font-medium ${
                      imageTab === 'analyze'
                        ? 'bg-[var(--faij-surface)] text-[var(--faij-text)] shadow-xs'
                        : 'text-[var(--faij-text-muted)]'
                    }`}
                  >
                    Analyze Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageTab('studio')}
                    className={`min-h-[36px] px-3 rounded-md text-xs font-medium ${
                      imageTab === 'studio'
                        ? 'bg-[var(--faij-surface)] text-[var(--faij-text)] shadow-xs'
                        : 'text-[var(--faij-text-muted)]'
                    }`}
                  >
                    Prompt &amp; SVG Studio
                  </button>
                </div>
              </div>

              {imageTab === 'analyze' ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                    <input
                      ref={analyzeFileRef}
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) setAnalyzeImage(await compressImageFile(f));
                      }}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => analyzeFileRef.current?.click()}
                        className="min-h-[44px] px-4 rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] text-xs font-medium flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4 text-cyan-400" />
                        {analyzeImage ? 'Replace Photo' : 'Upload Photo'}
                      </button>
                      {analyzeImage && (
                        <span className="text-xs text-[var(--faij-text-muted)]">{analyzeImage.name}</span>
                      )}
                    </div>
                    {analyzeImage && (
                      <img
                        src={analyzeImage.data}
                        alt="Uploaded preview"
                        referrerPolicy="no-referrer"
                        className="max-h-64 rounded-xl border border-[var(--faij-border)] object-contain"
                      />
                    )}
                    <input
                      type="text"
                      value={analyzeQuestion}
                      onChange={(e) => setAnalyzeQuestion(e.target.value)}
                      placeholder="Optional question (e.g., Extract text, solve this equation, explain diagram)..."
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3.5 text-sm"
                    />
                    <button
                      type="button"
                      disabled={loading || !analyzeImage}
                      onClick={() =>
                        void runTextTool(
                          'image-analyze',
                          { question: analyzeQuestion },
                          setAnalyzeOutput,
                          analyzeImage
                        )
                      }
                      className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-40 text-[var(--faij-accent-fg)] text-sm font-medium"
                    >
                      {loading ? 'Analyzing Photo...' : 'Analyze with Gemini Vision'}
                    </button>
                  </div>
                  {renderOutputCard('Photo Analysis', analyzeOutput, 'image-analysis')}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                    <div className="text-xs text-[var(--faij-text-muted)]">
                      Creates an AI image prompt plus an instant downloadable SVG vector graphic. (Photorealistic raster image models require a paid billing-enabled Gemini key.)
                    </div>
                    <input
                      type="text"
                      value={studioStyle}
                      onChange={(e) => setStudioStyle(e.target.value)}
                      placeholder="Style (e.g., Minimalist Editorial Poster, Flat Geometry)"
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3.5 text-sm"
                    />
                    <textarea
                      rows={3}
                      value={studioPrompt}
                      onChange={(e) => setStudioPrompt(e.target.value)}
                      placeholder="Describe your artwork or poster idea..."
                      className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void runImageStudio()}
                      className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                    >
                      {loading ? 'Designing...' : 'Generate Prompt & Vector Graphic'}
                    </button>
                  </div>

                  {studioResult && (
                    <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold">{studioResult.title}</h3>
                        {studioResult.svgCode && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile(
                                'faij-graphic.svg',
                                studioResult.svgCode,
                                'image/svg+xml;charset=utf-8'
                              )
                            }
                            className="min-h-[36px] px-3 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5 text-amber-400" /> Download SVG
                          </button>
                        )}
                      </div>
                      {studioResult.svgCode && (
                        <div className="rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 overflow-hidden">
                          <img
                            src={`data:image/svg+xml;utf8,${encodeURIComponent(studioResult.svgCode)}`}
                            alt={studioResult.title}
                            className="w-full max-h-80 object-contain mx-auto"
                          />
                        </div>
                      )}
                      <div className="space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-[var(--faij-text-muted)]">Detailed Image Prompt</div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                toggleSpeakTool('studio-prompt', studioResult.detailedPrompt || '')
                              }
                              className="min-h-[32px] px-2.5 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1 hover:bg-[var(--faij-surface-muted)]"
                            >
                              {speakingKey === 'studio-prompt' ? (
                                <>
                                  <VolumeX className="w-3.5 h-3.5 text-amber-400" /> Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Listen
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyValue('studio-prompt', studioResult.detailedPrompt || '')}
                              className="min-h-[32px] px-2.5 rounded-lg border border-[var(--faij-accent-border)] bg-[var(--faij-accent-soft)] text-xs font-semibold flex items-center gap-1"
                            >
                              {copiedKey === 'studio-prompt' ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-sky-400" /> Copy Prompt
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-[var(--faij-surface-muted)] border border-[var(--faij-border)] font-mono whitespace-pre-wrap break-words">
                          {studioResult.detailedPrompt}
                        </div>
                      </div>

                      {studioResult.negativePrompt && (
                        <div className="space-y-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-semibold text-[var(--faij-text-muted)]">Negative Prompt</div>
                            <button
                              type="button"
                              onClick={() =>
                                void copyValue('studio-neg-prompt', studioResult.negativePrompt || '')
                              }
                              className="min-h-[32px] px-2.5 rounded-lg border border-[var(--faij-border)] text-xs font-medium flex items-center gap-1 hover:bg-[var(--faij-surface-muted)]"
                            >
                              {copiedKey === 'studio-neg-prompt' ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-sky-400" /> Copy Negative Prompt
                                </>
                              )}
                            </button>
                          </div>
                          <div className="p-3 rounded-xl bg-[var(--faij-surface-muted)] border border-[var(--faij-border)] font-mono whitespace-pre-wrap break-words">
                            {studioResult.negativePrompt}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4. VIDEO AI */}
          {activeTool === 'video' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Video AI — Script &amp; Storyboard Studio</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Creates complete scene-by-scene shot lists, voiceovers, B-roll cues, and SEO tags. (Direct MP4 rendering requires a paid Veo/Omni billing key.)
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1">Format</label>
                    <select
                      value={videoPlatform}
                      onChange={(e) => setVideoPlatform(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                    >
                      <option>YouTube Shorts / Reels</option>
                      <option>YouTube Long-Form</option>
                      <option>Educational Explainer</option>
                      <option>Product Promo</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--faij-text-muted)] mb-1">Duration</label>
                    <select
                      value={videoDuration}
                      onChange={(e) => setVideoDuration(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                    >
                      <option>30 seconds</option>
                      <option>60 seconds</option>
                      <option>3 minutes</option>
                      <option>8 minutes</option>
                    </select>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={videoConcept}
                  onChange={(e) => setVideoConcept(e.target.value)}
                  placeholder="Describe your video concept..."
                  className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void runTextTool(
                      'video-script',
                      { platform: videoPlatform, duration: videoDuration, concept: videoConcept },
                      setVideoOutput
                    )
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                >
                  {loading ? 'Building Storyboard...' : 'Generate Video Storyboard'}
                </button>
              </div>
              {renderOutputCard('Video Storyboard & Script', videoOutput, 'video')}
            </div>
          )}

          {/* 5. WRITING AI */}
          {activeTool === 'writing' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Writing AI</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Essays, school/office applications, formal letters, poems, stories, and grammar fixes.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                <select
                  value={writingFormat}
                  onChange={(e) => setWritingFormat(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                >
                  <option>Essay</option>
                  <option>School / Office Leave Application</option>
                  <option>Formal Letter</option>
                  <option>Professional Email</option>
                  <option>Hindi / Urdu Poem</option>
                  <option>Short Story</option>
                  <option>Grammar Proofread &amp; Polish</option>
                </select>
                <textarea
                  rows={4}
                  value={writingTopic}
                  onChange={(e) => setWritingTopic(e.target.value)}
                  placeholder="Enter topic, recipient, or paste draft to polish..."
                  className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void runTextTool(
                      'writing',
                      { format: writingFormat, topic: writingTopic },
                      setWritingOutput
                    )
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                >
                  {loading ? 'Composing...' : 'Write Content'}
                </button>
              </div>
              {renderOutputCard('Writing Output', writingOutput, 'writing')}
            </div>
          )}

          {/* 6. BUSINESS AI */}
          {activeTool === 'business' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Business AI</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Marketing plans, WhatsApp pitches, product listings, and pricing strategies.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                <select
                  value={businessTask}
                  onChange={(e) => setBusinessTask(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                >
                  <option>Marketing Plan</option>
                  <option>WhatsApp / Sales Pitch</option>
                  <option>Business Idea &amp; Budget</option>
                  <option>Product Description</option>
                  <option>Customer Support Reply</option>
                </select>
                <textarea
                  rows={4}
                  value={businessDetails}
                  onChange={(e) => setBusinessDetails(e.target.value)}
                  placeholder="Describe your shop, product, audience, or goal..."
                  className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void runTextTool(
                      'business',
                      { task: businessTask, details: businessDetails },
                      setBusinessOutput
                    )
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                >
                  {loading ? 'Analyzing...' : 'Generate Business Plan'}
                </button>
              </div>
              {renderOutputCard('Business Strategy', businessOutput, 'business')}
            </div>
          )}

          {/* 7. CALCULATOR */}
          {activeTool === 'calculator' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Smart Calculator</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Works 100% offline for instant math, scientific functions, GST, plus optional AI step-by-step solving.
                </p>
              </div>

              <div className="grid md:grid-cols-5 gap-4 items-start">
                <div className="md:col-span-3 rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-4 space-y-3">
                  <div className="rounded-xl bg-[var(--faij-surface-muted)] p-3.5 text-right space-y-1">
                    <input
                      type="text"
                      value={calcExpr}
                      onChange={(e) => setCalcExpr(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCalcEvaluate();
                      }}
                      placeholder="Type expression e.g. 25 × 48"
                      className="w-full bg-transparent text-right text-sm font-mono focus:outline-none text-[var(--faij-text-muted)]"
                    />
                    <div className="text-3xl font-semibold font-mono tabular-nums truncate">{calcResult}</div>
                  </div>

                  {/* Quick Scientific & GST Row */}
                  <div className="grid grid-cols-4 gap-2">
                    {['sin(', 'cos(', 'tan(', 'log('].map((fn) => (
                      <button
                        key={fn}
                        type="button"
                        onClick={() => onCalcKey(fn)}
                        className="min-h-[38px] rounded-lg border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] text-xs font-mono font-medium"
                      >
                        {fn.replace('(', '')}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {calcButtons.map((btn) => {
                      const isEquals = btn === '=';
                      const isOp = ['÷', '×', '-', '+', '^', '%'].includes(btn);
                      return (
                        <button
                          key={btn}
                          type="button"
                          onClick={() => onCalcKey(btn)}
                          className={`min-h-[48px] rounded-xl text-sm font-semibold font-mono transition-colors ${
                            isEquals
                              ? 'bg-[var(--faij-accent)] text-[var(--faij-accent-fg)]'
                              : isOp
                                ? 'bg-[var(--faij-accent-soft)] text-[var(--faij-text)] border border-[var(--faij-accent-border)]/40'
                                : 'bg-[var(--faij-bg)] border border-[var(--faij-border)] hover:bg-[var(--faij-surface-muted)]'
                          }`}
                        >
                          {btn === 'sqrt(' ? '√' : btn}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={loading || (!calcExpr.trim() && calcHistory.length === 0)}
                    onClick={() => void handleCalcExplainWithAi()}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-surface-muted)] hover:border-[var(--faij-accent-border)] text-xs font-semibold"
                  >
                    {loading ? 'Explaining...' : 'Explain Step-by-Step with AI'}
                  </button>
                </div>

                <div className="md:col-span-2 rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-4 space-y-3">
                  <div className="text-xs font-semibold text-[var(--faij-text-muted)]">Recent Calculations</div>
                  {calcHistory.length === 0 ? (
                    <div className="text-xs text-[var(--faij-text-muted)] py-4">
                      Try 25 × 48 or sqrt(144) to see history here.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {calcHistory.map((item, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            setCalcExpr(item.expr);
                            setCalcResult(item.res);
                          }}
                          className="w-full text-right p-2.5 rounded-xl bg-[var(--faij-bg)] border border-[var(--faij-border)] hover:border-[var(--faij-accent-border)]"
                        >
                          <div className="text-xs font-mono text-[var(--faij-text-muted)] truncate">{item.expr}</div>
                          <div className="text-sm font-semibold font-mono tabular-nums">= {item.res}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {renderOutputCard('Step-by-Step Solution', calcAiExplain, 'calc-explain')}
            </div>
          )}

          {/* 8. TRANSLATION AI */}
          {activeTool === 'translate' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Translation AI</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Accurate translation across Hindi, Hinglish, English, and Urdu with pronunciation notes.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={transFrom}
                    onChange={(e) => setTransFrom(e.target.value)}
                    className="flex-1 min-w-[120px] min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                  >
                    <option>Auto-Detect</option>
                    <option>English</option>
                    <option>Hindi</option>
                    <option>Hinglish</option>
                    <option>Urdu</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (transFrom !== 'Auto-Detect') {
                        const prevFrom = transFrom;
                        setTransFrom(transTo);
                        setTransTo(prevFrom);
                      }
                    }}
                    aria-label="Swap languages"
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--faij-border)] flex items-center justify-center"
                  >
                    <ArrowLeftRight className="w-4 h-4 text-indigo-400" />
                  </button>
                  <select
                    value={transTo}
                    onChange={(e) => setTransTo(e.target.value)}
                    className="flex-1 min-w-[120px] min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                  >
                    <option>Hindi</option>
                    <option>English</option>
                    <option>Hinglish</option>
                    <option>Urdu</option>
                  </select>
                  <select
                    value={transTone}
                    onChange={(e) => setTransTone(e.target.value)}
                    className="min-h-[44px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-sm"
                  >
                    <option>Natural</option>
                    <option>Formal</option>
                    <option>Simple</option>
                  </select>
                </div>

                <textarea
                  rows={4}
                  value={transText}
                  onChange={(e) => setTransText(e.target.value)}
                  placeholder="Enter text to translate (e.g., I love my mother.)..."
                  className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                />

                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void runTextTool(
                      'translate',
                      { from: transFrom, to: transTo, tone: transTone, text: transText },
                      setTransOutput
                    )
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                >
                  {loading ? 'Translating...' : 'Translate Now'}
                </button>
              </div>
              {renderOutputCard(`Translation (${transTo})`, transOutput, 'translate')}
            </div>
          )}

          {/* 9. TEXT SUMMARIZATION */}
          {activeTool === 'summarize' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Text Summarization</h1>
                <p className="text-sm text-[var(--faij-text-muted)]">
                  Paste articles, study chapters, or long messages to get crisp bullet points and takeaways.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--faij-border)] bg-[var(--faij-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-[var(--faij-text-muted)] tabular-nums">
                    Input Words: {sumText.trim() ? sumText.trim().split(/\s+/).length : 0}
                  </div>
                  <select
                    value={sumLength}
                    onChange={(e) => setSumLength(e.target.value)}
                    className="min-h-[38px] rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] px-3 text-xs font-medium"
                  >
                    <option>Short</option>
                    <option>Medium</option>
                    <option>Detailed</option>
                  </select>
                </div>
                <textarea
                  rows={6}
                  value={sumText}
                  onChange={(e) => setSumText(e.target.value)}
                  placeholder="Paste long text or notes here..."
                  className="w-full rounded-xl border border-[var(--faij-border)] bg-[var(--faij-bg)] p-3 text-sm"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void runTextTool('summarize', { length: sumLength, text: sumText }, setSumOutput)
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--faij-accent)] hover:bg-[var(--faij-accent-hover)] disabled:opacity-50 text-[var(--faij-accent-fg)] text-sm font-medium"
                >
                  {loading ? 'Summarizing...' : 'Summarize Text'}
                </button>
              </div>
              {renderOutputCard('Summary & Key Points', sumOutput, 'summary')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
