import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

async function copyTextSafely(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded px-1.5 py-0.5 text-[0.88em] font-mono bg-[var(--faij-surface-muted)] border border-[var(--faij-border)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

interface FormattedTextProps {
  text: string;
  rtl?: boolean;
}

export const FormattedText: React.FC<FormattedTextProps> = ({ text, rtl = false }) => {
  const [copiedBlockIdx, setCopiedBlockIdx] = useState<number | null>(null);
  const blocks = text.split(/```/);

  const handleCopyBlock = async (idx: number, content: string) => {
    const ok = await copyTextSafely(content);
    if (ok) {
      setCopiedBlockIdx(idx);
      setTimeout(() => setCopiedBlockIdx((curr) => (curr === idx ? null : curr)), 1600);
    }
  };

  return (
    <div dir={rtl ? 'rtl' : 'auto'} className="space-y-2.5 leading-relaxed break-words">
      {blocks.map((block, blockIdx) => {
        if (blockIdx % 2 === 1) {
          const lines = block.split('\n');
          const lang = lines[0]?.trim();
          const hasLangTag = Boolean(lang && /^[a-zA-Z0-9_-]+$/.test(lang));
          const codeBody = lines.slice(hasLangTag ? 1 : 0).join('\n').trim();
          const isPromptBlock = !hasLangTag || /^(text|prompt|txt|markdown|md)$/i.test(lang || '');

          return (
            <div
              key={blockIdx}
              dir="ltr"
              className="rounded-xl border border-[var(--faij-accent-border)]/45 bg-[var(--faij-surface-muted)] overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--faij-border)] bg-[var(--faij-surface)]/70">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--faij-text-muted)]">
                  {isPromptBlock ? 'Prompt / Text' : lang}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyBlock(blockIdx, codeBody)}
                  className="min-h-[30px] px-2.5 rounded-lg border border-[var(--faij-border)] bg-[var(--faij-bg)] hover:border-[var(--faij-accent-border)] text-[var(--faij-text)] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  {copiedBlockIdx === blockIdx ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-sky-400" />
                      {isPromptBlock ? 'Copy Prompt' : 'Copy'}
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto p-3 text-xs font-mono whitespace-pre-wrap break-words">
                <code>{codeBody}</code>
              </pre>
            </div>
          );
        }

        const lines = block.split('\n');
        return (
          <div key={blockIdx} className="space-y-1.5">
            {lines.map((rawLine, lineIdx) => {
              const line = rawLine.trim();
              if (!line) return <div key={lineIdx} className="h-1" />;

              if (line.startsWith('### ')) {
                return (
                  <h4 key={lineIdx} className="text-sm font-semibold pt-1">
                    {renderInline(line.slice(4))}
                  </h4>
                );
              }
              if (line.startsWith('## ')) {
                return (
                  <h3 key={lineIdx} className="text-base font-semibold pt-1">
                    {renderInline(line.slice(3))}
                  </h3>
                );
              }
              if (line.startsWith('# ')) {
                return (
                  <h2 key={lineIdx} className="text-lg font-semibold pt-1">
                    {renderInline(line.slice(2))}
                  </h2>
                );
              }
              if (/^[-*•]\s+/.test(line)) {
                return (
                  <div key={lineIdx} className="flex gap-2 ps-1">
                    <span className="select-none text-[var(--faij-text-muted)] font-semibold">•</span>
                    <div className="flex-1">{renderInline(line.replace(/^[-*•]\s+/, ''))}</div>
                  </div>
                );
              }
              if (/^\d+[.)]\s+/.test(line)) {
                const numMatch = line.match(/^(\d+[.)])\s+(.*)$/);
                if (numMatch) {
                  return (
                    <div key={lineIdx} className="flex gap-2 ps-1">
                      <span className="font-mono text-xs pt-0.5 tabular-nums text-[var(--faij-text-muted)] font-semibold">
                        {numMatch[1]}
                      </span>
                      <div className="flex-1">{renderInline(numMatch[2])}</div>
                    </div>
                  );
                }
              }

              return <p key={lineIdx}>{renderInline(rawLine)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
};
