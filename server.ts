import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const CHAT_MODEL = 'gemini-4-hydrogen';
const FAST_MODEL = 'gemini-3.1-flash-lite';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

function getApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

const ai = new GoogleGenAI({
  apiKey: getApiKey() || 'MISSING_API_KEY',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: getApiKey() || 'MISSING_API_KEY',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function createClientIfNeeded() {
  const key = getApiKey();
  if (!key) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured in server environment. Please set it in Settings > Secrets.'),
      { status: 503 }
    );
  }
  return { ai, ttsAi };
}

type LanguageCode = 'hi' | 'hinglish' | 'en' | 'ur';
type ChatMode = 'general' | 'student';

function getLanguageDirective(lang: LanguageCode): string {
  switch (lang) {
    case 'hi':
      return 'Respond in clear, natural Hindi (Devanagari script) by default. If the user writes in another language, prioritize Hindi unless they explicitly ask for translation or another language.';
    case 'hinglish':
      return 'Respond in natural, everyday Hinglish (Hindi written in Roman/Latin script mixed cleanly with English terms where natural, just like Indian students and professionals speak).';
    case 'ur':
      return 'Respond in clear, respectful Urdu (Nastaliq/Arabic script) by default unless the user explicitly asks for another language.';
    case 'en':
    default:
      return 'Respond in clear, natural English by default. If the user writes their question in Hindi or Urdu script, match their script unless they ask otherwise.';
  }
}

function buildChatSystemInstruction(mode: ChatMode, language: LanguageCode): string {
  const langRule = getLanguageDirective(language);
  const modeRule =
    mode === 'student'
      ? 'You are in Student Mode inside FAIJ HELP AI. Teach clearly with step-by-step explanations, key definitions, formulas, simple real-life examples, and crisp bullet points suited for school/college exams.'
      : 'You are FAIJ HELP AI, a fast, accurate everyday assistant. Give direct, helpful, well-structured answers immediately.';

  return [
    modeRule,
    langRule,
    'Answer the exact question directly and accurately (science, math, general knowledge, coding, writing, daily life).',
    'When the user asks for an AI prompt, image/video prompt, template, script prompt, or code snippet, provide the ready-to-use prompt inside a clean triple-backtick block (```text ... ```) so the user can copy it with one tap.',
    'Never promote app features, menus, or buttons unless the user specifically asks about the app.',
    'Do not fabricate facts. If an uploaded image is blurry or unreadable, say so clearly.',
  ].join(' ');
}

function formatApiError(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; code?: number; message?: string };
  let rawMessage = errorObj?.message || 'Unexpected AI service error.';

  // Extract inner message if SDK serialized a JSON error payload
  if (rawMessage.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: { message?: string; code?: number } };
      if (parsed?.error?.message) {
        rawMessage = parsed.error.message;
      }
    } catch {
      // keep rawMessage
    }
  }

  let status = Number(errorObj?.status || errorObj?.code || 500);
  if (Number.isNaN(status) || status < 400 || status > 599) status = 500;

  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED') || status === 403) {
    return {
      status: 403,
      message: 'API key permission error or invalid key. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'Rate limit or quota reached on the Gemini API. Please retry in a few seconds.',
    };
  }
  if (rawMessage.includes('NOT_FOUND') || status === 404) {
    return {
      status: 404,
      message: 'Configured Gemini model was not found. Please check model availability.',
    };
  }
  if (status === 503 || rawMessage.toLowerCase().includes('high demand')) {
    return {
      status: 503,
      message: 'AI server is temporarily busy due to high demand. Please retry in a moment.',
    };
  }
  return { status, message: rawMessage };
}

function withTimeout<T>(promise: Promise<T>, ms = 25000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error('Request timed out. Please try again.'), { status: 504 })), ms)
    ),
  ]);
}

async function withModelFallback<T>(
  runWithModel: (model: string) => Promise<T>,
  primaryTimeoutMs = 10000,
  fallbackTimeoutMs = 25000
): Promise<{ result: T; modelUsed: string }> {
  try {
    const result = await withTimeout(runWithModel(CHAT_MODEL), primaryTimeoutMs);
    return { result, modelUsed: CHAT_MODEL };
  } catch (primaryErr) {
    const { status } = formatApiError(primaryErr);
    if (status === 400 || status === 403) {
      throw primaryErr;
    }
    // Fallback to Gemini 3.1 Flash Lite on 503/high-demand/timeout/404
    const fallbackResult = await withTimeout(runWithModel(FAST_MODEL), fallbackTimeoutMs);
    return { result: fallbackResult, modelUsed: FAST_MODEL };
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await withTimeout(fn(), 25000);
    } catch (err) {
      lastErr = err;
      const { status } = formatApiError(err);
      if (status === 400 || status === 403 || status === 404 || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

interface IncomingHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface ImageAttachment {
  mimeType: string;
  data: string;
}

function sanitizeBase64(dataUrlOrRaw: string): string {
  const commaIdx = dataUrlOrRaw.indexOf(',');
  const raw =
    dataUrlOrRaw.startsWith('data:') && commaIdx !== -1
      ? dataUrlOrRaw.slice(commaIdx + 1)
      : dataUrlOrRaw;
  return raw.replace(/\s+/g, '');
}

function resolveImageMimeType(image: ImageAttachment): string {
  if (image.data?.startsWith('data:')) {
    const match = image.data.match(/^data:([^;]+);base64,/);
    if (match?.[1]) return match[1];
  }
  return image.mimeType || 'image/jpeg';
}

function buildConversationContents(
  history: IncomingHistoryItem[] | undefined,
  message: string,
  image?: ImageAttachment
) {
  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];

  if (Array.isArray(history)) {
    for (const item of history.slice(-14)) {
      if (!item?.text?.trim()) continue;
      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.text }],
      });
    }
  }

  const currentParts: Array<Record<string, unknown>> = [];
  if (image?.data) {
    const cleanB64 = sanitizeBase64(image.data);
    if (cleanB64.length > 64) {
      currentParts.push({
        inlineData: {
          mimeType: resolveImageMimeType(image),
          data: cleanB64,
        },
      });
    }
  }
  currentParts.push({
    text: message?.trim() || 'Please analyze this image carefully and explain what you see.',
  });

  contents.push({ role: 'user', parts: currentParts });
  return contents;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      app: 'FAIJ HELP AI',
      models: {
        primary: CHAT_MODEL,
        fast: FAST_MODEL,
        transcribe: TRANSCRIBE_MODEL,
        tts: TTS_MODEL,
      },
      gemini31Available: true,
      hasApiKey: Boolean(getApiKey()),
    });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const { ai: client } = createClientIfNeeded();
      const {
        message = '',
        history = [],
        mode = 'general',
        language = 'hi',
        image,
      } = req.body as {
        message?: string;
        history?: IncomingHistoryItem[];
        mode?: ChatMode;
        language?: LanguageCode;
        image?: ImageAttachment;
      };

      if (!message.trim() && !image?.data) {
        return res.status(400).json({ error: 'Please enter a message or attach a photo.' });
      }

      const contents = buildConversationContents(history, message, image);
      const thinkingLevel = mode === 'student' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;

      const { result: response, modelUsed } = await withModelFallback((model) =>
        client.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: buildChatSystemInstruction(mode, language),
            thinkingConfig: { thinkingLevel },
          },
        })
      );

      const text = response.text?.trim();
      if (!text) {
        return res.status(502).json({ error: 'Empty response received from Gemini. Please try again.' });
      }

      return res.json({ text, model: modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const { ai: client } = createClientIfNeeded();
      const {
        message = '',
        history = [],
        mode = 'general',
        language = 'hi',
        image,
      } = req.body as {
        message?: string;
        history?: IncomingHistoryItem[];
        mode?: ChatMode;
        language?: LanguageCode;
        image?: ImageAttachment;
      };

      if (!message.trim() && !image?.data) {
        sendEvent({ error: 'Please enter a message or attach a photo.' });
        return res.end();
      }

      const contents = buildConversationContents(history, message, image);
      const thinkingLevel = mode === 'student' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
      const systemInstruction = buildChatSystemInstruction(mode, language);

      const streamFromModel = async (model: string, timeoutMs: number): Promise<string> => {
        const stream = await withTimeout(
          client.models.generateContentStream({
            model,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel },
            },
          }),
          timeoutMs
        );

        let text = '';
        for await (const chunk of stream) {
          const piece =
            chunk.text ||
            chunk.candidates?.[0]?.content?.parts
              ?.map((p) => ('text' in p && typeof p.text === 'string' ? p.text : ''))
              .join('') ||
            '';
          if (piece) {
            text += piece;
            sendEvent({ chunk: piece });
          }
        }
        return text;
      };

      let fullText = '';
      let usedModel = CHAT_MODEL;

      try {
        fullText = await streamFromModel(CHAT_MODEL, 12000);
      } catch (primaryErr) {
        const { status } = formatApiError(primaryErr);
        if (status === 400 || status === 403) {
          throw primaryErr;
        }
      }

      if (!fullText.trim()) {
        usedModel = FAST_MODEL;
        try {
          fullText = await streamFromModel(FAST_MODEL, 25000);
        } catch {
          // Final fallback to unary generateContent on FAST_MODEL
          const unary = await withTimeout(
            client.models.generateContent({
              model: FAST_MODEL,
              contents,
              config: {
                systemInstruction,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            }),
            25000
          );
          const unaryText = unary.text?.trim() || '';
          if (unaryText) {
            fullText = unaryText;
            sendEvent({ chunk: unaryText });
          }
        }
      }

      if (!fullText.trim()) {
        sendEvent({ error: 'No response generated. Please try again.' });
      } else {
        sendEvent({ done: true, model: usedModel });
      }
      return res.end();
    } catch (err) {
      const { message } = formatApiError(err);
      sendEvent({ error: message });
      return res.end();
    }
  });

  app.post('/api/tools/run', async (req: Request, res: Response) => {
    try {
      const { ai: client } = createClientIfNeeded();
      const { tool, payload = {}, language = 'hi', image } = req.body as {
        tool: string;
        payload?: Record<string, string>;
        language?: LanguageCode;
        image?: ImageAttachment;
      };

      const langRule = getLanguageDirective(language);

      if (tool === 'study') {
        const topic = (payload.topic || '').trim();
        const subject = (payload.subject || 'General').trim();
        const level = (payload.level || 'High School').trim();
        if (!topic && !image?.data) {
          return res.status(400).json({ error: 'Enter a topic, question, or attach a textbook photo.' });
        }

        const parts: Array<Record<string, unknown>> = [];
        if (image?.data) {
          const cleanB64 = sanitizeBase64(image.data);
          if (cleanB64.length > 64) {
            parts.push({ inlineData: { mimeType: resolveImageMimeType(image), data: cleanB64 } });
          }
        }
        parts.push({
          text: `Subject: ${subject}. Class/Level: ${level}. Question/Topic: ${topic || 'Solve and explain the uploaded study image.'}`,
        });

        const { result: response, modelUsed } = await withModelFallback((model) =>
          client.models.generateContent({
            model,
            contents: { parts },
            config: {
              systemInstruction: `You are Study AI inside FAIJ HELP AI. ${langRule} Provide accurate, exam-ready educational explanations and 3 multiple-choice practice questions.`,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: ['title', 'explanation', 'keyPoints', 'formulasOrRules', 'quiz'],
                properties: {
                  title: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                  formulasOrRules: { type: Type.ARRAY, items: { type: Type.STRING } },
                  quiz: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['question', 'options', 'correctIndex', 'explanation'],
                      properties: {
                        question: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctIndex: { type: Type.INTEGER },
                        explanation: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          })
        );

        const parsed = JSON.parse((response.text || '{}').trim());
        return res.json({ result: parsed, model: modelUsed });
      }

      if (tool === 'image-studio') {
        const idea = (payload.prompt || '').trim();
        const style = (payload.style || 'Minimalist Editorial').trim();
        if (!idea) {
          return res.status(400).json({ error: 'Describe the visual or poster concept first.' });
        }

        const { result: response, modelUsed } = await withModelFallback((model) =>
          client.models.generateContent({
            model,
            contents: `Design concept: "${idea}". Visual style: "${style}". Generate a detailed AI image generation prompt, color palette hex codes, and a clean valid standalone <svg viewBox="0 0 800 500" xmlns="http://www.w3.org/2000/svg">...</svg> vector graphic/poster representing this idea cleanly with shapes and typography.`,
            config: {
              systemInstruction: `You are Image Studio AI. ${langRule} Ensure the svgCode is self-contained, safe, clean SVG with no <script> tags or external URLs.`,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  detailedPrompt: { type: Type.STRING },
                  negativePrompt: { type: Type.STRING },
                  palette: { type: Type.ARRAY, items: { type: Type.STRING } },
                  svgCode: { type: Type.STRING },
                },
              },
            },
          })
        );

        const parsed = JSON.parse((response.text || '{}').trim());
        if (typeof parsed.svgCode === 'string') {
          parsed.svgCode = parsed.svgCode.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
        }
        return res.json({ result: parsed, model: modelUsed });
      }

      if (tool === 'phrases') {
        const category = (payload.category || 'Daily Conversation').trim();
        const { result: response, modelUsed } = await withModelFallback((model) =>
          client.models.generateContent({
            model,
            contents: `Generate 6 practical, real-life spoken phrases for category "${category}" with English phrase, Hindi meaning (Devanagari), Hinglish pronunciation, Urdu translation, and a short example sentence.`,
            config: {
              systemInstruction: 'Return clean, accurate multilingual spoken phrases as JSON.',
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    english: { type: Type.STRING },
                    hindi: { type: Type.STRING },
                    pronunciation: { type: Type.STRING },
                    urdu: { type: Type.STRING },
                    example: { type: Type.STRING },
                  },
                },
              },
            },
          })
        );
        const parsed = JSON.parse((response.text || '[]').trim());
        return res.json({ result: parsed, model: modelUsed });
      }

      // Text-based tools: creator, image-analyze, video-script, writing, business, translate, summarize
      const toolPrompts: Record<string, { system: string; user: string }> = {
        creator: {
          system: `You are Creator AI. ${langRule} Produce catchy hooks, a ready-to-read script, visual cues, CTA, and relevant hashtags.`,
          user: `Platform: ${payload.platform || 'YouTube'}. Topic: ${payload.topic || ''}. Tone: ${payload.tone || 'Engaging'}.`,
        },
        'image-analyze': {
          system: `You are Image Understanding AI. ${langRule} Extract any visible text accurately, describe objects/diagrams, and answer the user's question about the image.`,
          user: payload.question || 'Analyze this photo in detail, extract any visible text, and explain the key points.',
        },
        'video-script': {
          system: `You are Video AI Script & Storyboard Director. ${langRule} Create a structured scene-by-scene storyboard with Scene Number, Duration, Visual Shot Description, Voiceover/Dialogue, On-Screen Text, plus SEO Title & Tags.`,
          user: `Video Concept: ${payload.concept || ''}. Platform: ${payload.platform || 'YouTube Shorts / Reels'}. Duration: ${payload.duration || '60 seconds'}.`,
        },
        writing: {
          system: `You are Writing AI. ${langRule} Write polished, well-formatted ${payload.format || 'essay/letter'} ready for immediate use.`,
          user: `Format: ${payload.format || 'Essay'}. Topic / Instructions: ${payload.topic || ''}.`,
        },
        business: {
          system: `You are Business AI Advisor. ${langRule} Provide practical, actionable business plans, marketing copy, pricing ideas, or customer communication.`,
          user: `Task: ${payload.task || 'Business Strategy'}. Business Details: ${payload.details || ''}.`,
        },
        translate: {
          system: `You are a precise multilingual translator specializing in Hindi, Hinglish, English, and Urdu. Provide the accurate translation first, followed by a brief pronunciation/transliteration note if helpful.`,
          user: `Translate from ${payload.from || 'Auto-Detect'} to ${payload.to || 'Hindi'} (${payload.tone || 'Natural'} tone):\n\n${payload.text || ''}`,
        },
        summarize: {
          system: `You are Text Summarization AI. ${langRule} Condense the provided text into: 1) Short 2-line Summary, 2) Key Bullet Points, and 3) Actionable Takeaways.`,
          user: `Summarize (${payload.length || 'Medium'}):\n\n${payload.text || ''}`,
        },
      };

      const spec = toolPrompts[tool];
      if (!spec) {
        return res.status(400).json({ error: `Unknown AI tool: ${tool}` });
      }

      if (tool === 'image-analyze' && !image?.data) {
        return res.status(400).json({ error: 'Please upload a photo to analyze.' });
      }

      if (tool !== 'image-analyze' && !Object.values(payload).some((v) => String(v || '').trim().length > 0)) {
        return res.status(400).json({ error: 'Please enter details before running this tool.' });
      }

      const parts: Array<Record<string, unknown>> = [];
      if (image?.data) {
        const cleanB64 = sanitizeBase64(image.data);
        if (cleanB64.length > 64) {
          parts.push({ inlineData: { mimeType: resolveImageMimeType(image), data: cleanB64 } });
        }
      }
      parts.push({ text: spec.user });

      const { result: response, modelUsed } = await withModelFallback((model) =>
        client.models.generateContent({
          model,
          contents: { parts },
          config: {
            systemInstruction: spec.system,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      const text = response.text?.trim();
      if (!text) {
        return res.status(502).json({ error: 'No response generated by Gemini.' });
      }
      return res.json({ text, model: modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    try {
      const { ai: client } = createClientIfNeeded();
      const { audioBase64, mimeType = 'audio/webm', language = 'hi' } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        language?: LanguageCode;
      };

      if (!audioBase64) {
        return res.status(400).json({ error: 'No audio data provided.' });
      }

      const langHint =
        language === 'hi'
          ? 'Transcribe accurately in Hindi (Devanagari) or English as spoken.'
          : language === 'ur'
            ? 'Transcribe accurately in Urdu or English as spoken.'
            : 'Transcribe accurately as spoken.';

      const response = await withRetry(() =>
        client.models.generateContent({
          model: TRANSCRIBE_MODEL,
          contents: {
            parts: [
              { inlineData: { mimeType, data: sanitizeBase64(audioBase64) } },
              { text: `${langHint} Return only the transcribed text.` },
            ],
          },
        })
      );

      return res.json({ text: (response.text || '').trim(), model: TRANSCRIBE_MODEL });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const { ttsAi: client } = createClientIfNeeded();
      const { text, voiceName = 'Kore' } = req.body as {
        text?: string;
        voiceName?: string;
      };

      const cleanText = (text || '').trim().slice(0, 1200);
      if (!cleanText) {
        return res.status(400).json({ error: 'No text provided for speech synthesis.' });
      }

      const response = await withRetry(() =>
        client.models.generateContent({
          model: TTS_MODEL,
          contents: [
            {
              role: 'user',
              parts: [{ text: cleanText }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        })
      );

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: 'TTS audio was not returned by Gemini.' });
      }

      return res.json({ audioBase64: base64Audio, mimeType: 'audio/wav', model: TTS_MODEL });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  app.get('/api/android-package', (req: Request, res: Response) => {
    const hostUrl = `${req.protocol}://${req.get('host')}`;
    const bundle = {
      appName: 'FAIJ HELP AI',
      applicationId: 'com.faijhelp.ai',
      versionName: '2.0.0',
      versionCode: 2,
      liveWebUrl: hostUrl,
      capacitorConfigTs: `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.faijhelp.ai',
  appName: 'FAIJ HELP AI',
  webDir: 'dist',
  server: {
    url: '${hostUrl}',
    cleartext: false
  },
  android: {
    allowMixedContent: false
  }
};

export default config;`,
      androidManifestPermissions: [
        'android.permission.INTERNET',
        'android.permission.RECORD_AUDIO',
        'android.permission.CAMERA',
      ],
      buildSteps: [
        '1. npm install && npm run build',
        '2. npm install @capacitor/core @capacitor/cli @capacitor/android',
        '3. npx cap init "FAIJ HELP AI" com.faijhelp.ai --web-dir=dist',
        '4. npx cap add android && npx cap sync android',
        '5. npx cap open android  (Build > Build Bundle(s) / APK(s) > Build APK(s) in Android Studio)',
      ],
    };
    res.setHeader('Content-Disposition', 'attachment; filename="faij-help-ai-android-setup.json"');
    res.json(bundle);
  });

  app.get('/privacy', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Privacy Policy — FAIJ HELP AI</title>
    <style>
      body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0B1210; color: #93C5FD; line-height: 1.65; font-weight: 500; }
      .wrap { max-width: 760px; margin: 0 auto; padding: 32px 20px 56px; }
      h1, h2 { color: #BFDBFE; font-weight: 600; margin-top: 28px; }
      h1 { font-size: 1.75rem; margin-top: 0; }
      h2 { font-size: 1.125rem; }
      .card { background: #121D1A; border: 1px solid #1E2E29; border-radius: 16px; padding: 24px; margin-top: 16px; }
      a { color: #60A5FA; text-decoration: underline; }
      .muted { color: #60A5FA; font-size: 0.9rem; }
    </style>
  </head>
  <body>
    <main class="wrap">
      <h1>FAIJ HELP AI — Privacy Policy</h1>
      <p class="muted">Effective Date: 2026 | Application Package: com.faijhelp.ai</p>

      <div class="card">
        <h2>1. Data We Process</h2>
        <p>FAIJ HELP AI processes the text prompts, photos, and optional voice recordings that you actively submit inside the app solely to generate AI responses, translations, study notes, and audio playback.</p>

        <h2>2. Device Permissions</h2>
        <p><strong>Microphone (Optional):</strong> Used only when you tap voice input or Voice Assistant mode to convert your speech into text.<br/>
        <strong>Camera / Photo Picker (Optional):</strong> Used only when you choose to attach or analyze an image.</p>

        <h2>3. Local Storage &amp; Chat History</h2>
        <p>Your chat sessions, preferences, theme settings, and saved notes are stored locally on your device in browser/app storage. You can edit, rename, or permanently delete your chat history anytime from the History sidebar or Settings.</p>

        <h2>4. Third-Party AI Processing</h2>
        <p>Submitted queries and attachments are transmitted securely over HTTPS to our backend service and processed via the Gemini API to return answers. We do not sell your personal information or display third-party advertising trackers.</p>

        <h2>5. Your Control &amp; Data Deletion</h2>
        <p>You may clear all locally stored sessions in one tap inside <strong>Settings &rarr; Clear Chat History</strong> or by uninstalling the app.</p>
      </div>

      <p style="margin-top: 24px;"><a href="/">&larr; Return to FAIJ HELP AI</a></p>
    </main>
  </body>
</html>`);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Serve a clean WebSocket-free @vite/client shim when HMR is disabled so the browser
    // never attempts failing wss://...:24678 connections across the Cloud Run preview proxy.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
if (typeof customElements !== 'undefined' && !customElements.get('vite-error-overlay')) {
  customElements.define('vite-error-overlay', ErrorOverlay);
}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FAIJ HELP AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FAIJ HELP AI server:', err);
  process.exit(1);
});
