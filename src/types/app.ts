export type LanguageCode = 'hi' | 'hinglish' | 'en' | 'ur';
export type ChatMode = 'general' | 'student';
export type ThemeId = 'emerald' | 'dark' | 'indigo' | 'sand';
export type VoiceEngine = 'browser' | 'gemini';
export type NavTab = 'chat' | 'voice' | 'tools' | 'phrases' | 'settings';

export type ToolId =
  | 'study'
  | 'creator'
  | 'image'
  | 'video'
  | 'writing'
  | 'business'
  | 'calculator'
  | 'translate'
  | 'summarize';

export interface ImageAttachment {
  mimeType: string;
  data: string; // data URL or raw base64
  name?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  image?: ImageAttachment;
  source?: 'gemini' | 'offline';
  error?: boolean;
  edited?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  mode: ChatMode;
  language: LanguageCode;
  createdAt?: number;
  updatedAt: number;
  customTitle?: boolean;
  messages: ChatMessage[];
}

export interface DailyPhrase {
  english: string;
  hindi: string;
  pronunciation: string;
  urdu: string;
  example: string;
  category?: string;
}

export interface AppSettings {
  theme: ThemeId;
  language: LanguageCode;
  defaultMode: ChatMode;
  voiceEngine: VoiceEngine;
  autoSpeakVoice: boolean;
  offlineMode: boolean;
  fontScale: 'normal' | 'large';
}

export interface StudyQuizItem {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyResult {
  title: string;
  explanation: string;
  keyPoints: string[];
  formulasOrRules: string[];
  quiz: StudyQuizItem[];
}

export interface ImageStudioResult {
  title: string;
  detailedPrompt: string;
  negativePrompt: string;
  palette: string[];
  svgCode: string;
}
