import type { ChatMode, LanguageCode } from '../types/app';

/**
 * Safe recursive-descent math expression evaluator (no eval/Function).
 */
export function evaluateMathExpression(rawInput: string): { ok: true; value: number; formatted: string } | { ok: false; error: string } {
  let expr = rawInput
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, `(${Math.PI})`)
    .replace(/\bpi\b/gi, `(${Math.PI})`)
    .replace(/\be\b/g, `(${Math.E})`)
    .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')
    .trim();

  if (!expr) {
    return { ok: false, error: 'Empty expression' };
  }

  let pos = 0;

  const skipWs = () => {
    while (pos < expr.length && /\s/.test(expr[pos])) pos++;
  };

  const parseExpression = (): number => {
    let val = parseTerm();
    while (true) {
      skipWs();
      if (expr[pos] === '+') {
        pos++;
        val += parseTerm();
      } else if (expr[pos] === '-') {
        pos++;
        val -= parseTerm();
      } else {
        break;
      }
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (true) {
      skipWs();
      if (expr[pos] === '*') {
        pos++;
        val *= parsePower();
      } else if (expr[pos] === '/') {
        pos++;
        const divisor = parsePower();
        if (divisor === 0) throw new Error('Division by zero');
        val /= divisor;
      } else {
        break;
      }
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (expr[pos] === '^') {
      pos++;
      const exponent = parsePower();
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (expr[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    if (expr[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (expr[pos] === '(') {
      pos++;
      const val = parseExpression();
      skipWs();
      if (expr[pos] !== ')') throw new Error('Missing closing parenthesis');
      pos++;
      return val;
    }

    const fnMatch = expr.slice(pos).match(/^(sqrt|sin|cos|tan|log|ln|abs)\s*\(/i);
    if (fnMatch) {
      const fnName = fnMatch[1].toLowerCase();
      pos += fnMatch[0].length;
      const arg = parseExpression();
      skipWs();
      if (expr[pos] !== ')') throw new Error(`Missing ) after ${fnName}`);
      pos++;
      switch (fnName) {
        case 'sqrt':
          if (arg < 0) throw new Error('Square root of negative number');
          return Math.sqrt(arg);
        case 'sin':
          return Math.sin((arg * Math.PI) / 180);
        case 'cos':
          return Math.cos((arg * Math.PI) / 180);
        case 'tan':
          return Math.tan((arg * Math.PI) / 180);
        case 'log':
          if (arg <= 0) throw new Error('Logarithm input must be > 0');
          return Math.log10(arg);
        case 'ln':
          if (arg <= 0) throw new Error('Natural log input must be > 0');
          return Math.log(arg);
        case 'abs':
          return Math.abs(arg);
      }
    }

    const numMatch = expr.slice(pos).match(/^\d+(?:\.\d+)?/);
    if (numMatch) {
      pos += numMatch[0].length;
      return Number(numMatch[0]);
    }

    throw new Error(`Unexpected token near "${expr.slice(pos, pos + 8)}"`);
  };

  try {
    const result = parseExpression();
    skipWs();
    if (pos < expr.length) {
      return { ok: false, error: `Unexpected input "${expr.slice(pos)}"` };
    }
    if (!Number.isFinite(result)) {
      return { ok: false, error: 'Result is infinite or undefined' };
    }
    const rounded = Math.abs(result - Math.round(result)) < 1e-10 ? Math.round(result) : Number(result.toPrecision(12));
    return { ok: true, value: rounded, formatted: String(rounded) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid math expression' };
  }
}

interface OfflineKnowledgeEntry {
  keywords: string[];
  hi: string;
  en: string;
  hinglish: string;
  ur: string;
}

const OFFLINE_KB: OfflineKnowledgeEntry[] = [
  {
    keywords: ['रासायनिक अभिक्रिया', 'chemical reaction', 'rasayanik abhikriya'],
    hi: '**रासायनिक अभिक्रिया (Chemical Reaction):**\nवह प्रक्रिया जिसमें एक या अधिक पदार्थ (अभिकारक) आपस में क्रिया करके नए गुणों वाले नए पदार्थ (उत्पाद) बनाते हैं, रासायनिक अभिक्रिया कहलाती है।\n\n**उदाहरण:**\n2H₂ + O₂ → 2H₂O (हाइड्रोजन और ऑक्सीजन मिलकर पानी बनाते हैं)।\n\n**मुख्य पहचान:** रंग बदलना, गैस निकलना, तापमान बदलना या अवक्षेप बनना।',
    en: '**Chemical Reaction:**\nA process in which one or more substances (reactants) transform into new substances (products) with different chemical properties.\n\n**Example:**\n2H₂ + O₂ → 2H₂O\n\n**Signs:** Color change, gas evolution, temperature change, or precipitate formation.',
    hinglish: '**Chemical Reaction (Rasayanik Abhikriya):**\nJab do ya zyada substances (reactants) milkar naye properties wala naya substance (product) banate hain, use chemical reaction kehte hain.\n\n**Example:** 2H₂ + O₂ → 2H₂O (Hydrogen aur Oxygen milkar water banate hain).',
    ur: '**کیمیائی تعامل (Chemical Reaction):**\nوہ عمل جس میں ایک یا زیادہ مادے (Reactants) آپس میں مل کر نئی خصوصیات والے نئے مادے (Products) بناتے ہیں۔\n\n**مثال:** 2H₂ + O₂ → 2H₂O',
  },
  {
    keywords: ['प्रकाश संश्लेषण', 'photosynthesis', 'prakash sanshleshan'],
    hi: '**प्रकाश संश्लेषण (Photosynthesis):**\nवह जैविक प्रक्रिया है जिसके द्वारा हरे पौधे सूर्य के प्रकाश, क्लोरोफिल, कार्बन डाइऑक्साइड (CO₂) और पानी (H₂O) की सहायता से अपना भोजन (ग्लूकोज़) बनाते हैं और ऑक्सीजन (O₂) छोड़ते हैं।\n\n**समीकरण:**\n6CO₂ + 6H₂O + सूर्य का प्रकाश → C₆H₁₂O₆ (ग्लूकोज़) + 6O₂',
    en: '**Photosynthesis:**\nThe process by which green plants use sunlight, chlorophyll, carbon dioxide (CO₂), and water (H₂O) to produce glucose and release oxygen (O₂).\n\n**Equation:**\n6CO₂ + 6H₂O + Sunlight → C₆H₁₂O₆ + 6O₂',
    hinglish: '**Photosynthesis (Prakash Sanshleshan):**\nIs process me hare paudhe sunlight, chlorophyll, CO₂ aur water ki madad se apna food (glucose) banate hain aur oxygen release karte hain.\n\n**Equation:** 6CO₂ + 6H₂O + Sunlight → C₆H₁₂O₆ + 6O₂',
    ur: '**ضیائی تالیف (Photosynthesis):**\nوہ عمل جس کے ذریعے سبز پودے سورج کی روشنی، کلوروفل، کاربن ڈائی آکسائیڈ اور پانی کی مدد سے اپنی غذا (گلوکوز) بناتے ہیں اور آکسیجن خارج کرتے ہیں۔',
  },
  {
    keywords: ['भारत की राजधानी', 'capital of india', 'bharat ki rajdhani', 'india capital'],
    hi: 'भारत की राजधानी **नई दिल्ली (New Delhi)** है।',
    en: 'The capital of India is **New Delhi**.',
    hinglish: 'Bharat ki rajdhani **New Delhi** hai.',
    ur: 'بھارت کا دارالحکومت **نئی دہلی (New Delhi)** ہے۔',
  },
  {
    keywords: ['i love my mother', 'translate: i love my mother'],
    hi: '"I love my mother" का हिंदी अनुवाद:\n**मैं अपनी माँ से प्यार करता हूँ / करती हूँ।**',
    en: '"I love my mother" means deep affection for one\'s mother. In Hindi: **मैं अपनी माँ से प्यार करता हूँ।**',
    hinglish: '"I love my mother" ka matlab hai: **Main apni maa se pyaar karta/karti hoon.**',
    ur: '"I love my mother" کا اردو ترجمہ:\n**میں اپنی ماں سے محبت کرتا ہوں / کرتی ہوں۔**',
  },
];

export function runOfflineEngine(query: string, language: LanguageCode, mode: ChatMode): string {
  const clean = query.trim();
  const lower = clean.toLowerCase();

  // 1. Check percentage pattern: "X% of Y"
  const pctMatch = lower.match(/(\d+(?:\.\d+)?)\s*%\s*(?:of|का)\s*(\d+(?:\.\d+)?)/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2]);
    const val = Number(((pct / 100) * base).toPrecision(10));
    return language === 'hi'
      ? `**गणना (Offline Engine):**\n${pct}% × ${base} = **${val}**`
      : `**Calculation (Offline Engine):**\n${pct}% of ${base} = **${val}**`;
  }

  // 2. Check direct arithmetic in query (e.g. "25 × 48 कितना होता है?" or "25 * 48")
  const mathCandidate = clean
    .replace(/(कितना होता है|kitna hota hai|calculate|what is|solve|=|\?)/gi, '')
    .trim();
  if (/^[\d\s+\-*/×÷^().%]+$/.test(mathCandidate) && /\d/.test(mathCandidate)) {
    const evalRes = evaluateMathExpression(mathCandidate);
    if (evalRes.ok) {
      return language === 'hi'
        ? `**गणना (Offline Engine):**\n${mathCandidate} = **${evalRes.formatted}**`
        : language === 'ur'
          ? `**حساب (Offline Engine):**\n${mathCandidate} = **${evalRes.formatted}**`
          : `**Calculation (Offline Engine):**\n${mathCandidate} = **${evalRes.formatted}**`;
    }
  }

  // 3. Check unit conversions (km to miles, c to f, kg to g)
  const kmMatch = lower.match(/(\d+(?:\.\d+)?)\s*km\s*(?:to|in)\s*miles?/i);
  if (kmMatch) {
    const km = Number(kmMatch[1]);
    return `${km} km = **${(km * 0.621371).toFixed(3)} miles** (Offline Engine)`;
  }
  const cToF = lower.match(/(-?\d+(?:\.\d+)?)\s*°?c\s*(?:to|in)\s*°?f/i);
  if (cToF) {
    const c = Number(cToF[1]);
    return `${c}°C = **${((c * 9) / 5 + 32).toFixed(2)}°F** (Offline Engine)`;
  }

  // 4. Offline Knowledge Base match
  for (const entry of OFFLINE_KB) {
    if (entry.keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      const answer = entry[language] || entry.en;
      return mode === 'student' ? `${answer}\n\n_(Offline Student Reference)_` : answer;
    }
  }

  // 5. Honest Offline Limitation Message
  if (language === 'hi') {
    return 'अभी **Offline Engine Mode** सक्रिय है। ऑफलाइन मोड में गणित की गणना (जैसे `25 × 48`), यूनिट कन्वर्जन, कैलकुलेटर, सेव की गई Chat History और बुनियादी विज्ञान/सामान्य ज्ञान उपलब्ध हैं।\n\nविस्तृत AI उत्तर, फ़ोटो विश्लेषण या नया कंटेंट बनाने के लिए **Online Gemini Mode** चालू करें और इंटरनेट से जुड़ें।';
  }
  if (language === 'ur') {
    return 'اس وقت **Offline Engine Mode** فعال ہے۔ آف لائن موڈ میں ریاضی کا حساب، یونٹ کنورژن، محفوظ چیٹ ہسٹری اور بنیادی معلومات دستیاب ہیں۔\n\nتفصیلی AI جواب یا تصویر کے تجزیے کے لیے **Online Gemini Mode** آن کریں۔';
  }
  if (language === 'hinglish') {
    return 'Abhi **Offline Engine Mode** active hai. Offline mode me math calculation (`25 × 48`), unit conversion, calculator, saved chat history aur basic study facts available hain.\n\nDetailed AI answers aur photo analysis ke liye **Online Gemini Mode** on karein.';
  }
  return '**Offline Engine Mode** is active. Offline mode supports math calculations (e.g., `25 × 48`), unit conversions, saved chat history, calculator, and built-in reference notes.\n\nSwitch to **Online Gemini Mode** with an internet connection for full AI answers and photo understanding.';
}
