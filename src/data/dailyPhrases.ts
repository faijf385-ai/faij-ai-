import type { DailyPhrase } from '../types/app';

export const PHRASE_CATEGORIES = [
  'Daily Conversation',
  'Student & Classroom',
  'Office & Career',
  'Travel & Shopping',
  'Polite & Respectful',
] as const;

export const BUILTIN_DAILY_PHRASES: Record<string, DailyPhrase[]> = {
  'Daily Conversation': [
    {
      english: 'How is everything going today?',
      hindi: 'आज सब कुछ कैसा चल रहा है?',
      pronunciation: 'Aaj sab kuch kaisa chal raha hai?',
      urdu: 'آج سب کچھ کیسا چل رہا ہے؟',
      example: 'Hi Rahul, how is everything going today?',
    },
    {
      english: 'Could you please explain that again?',
      hindi: 'क्या आप इसे फिर से समझा सकते हैं?',
      pronunciation: 'Kya aap ise phir se samjha sakte hain?',
      urdu: 'کیا آپ اسے دوبارہ سمجھا سکتے ہیں؟',
      example: 'I missed the last point—could you please explain that again?',
    },
    {
      english: 'Let me think about it for a moment.',
      hindi: 'मुझे एक पल के लिए इसके बारे میں सोचने दें।',
      pronunciation: 'Mujhe ek pal ke liye iske baare me sochne dein.',
      urdu: 'مجھے ایک لمحے کے لیے اس بارے میں سوچنے دیں۔',
      example: 'That is a good offer. Let me think about it for a moment.',
    },
    {
      english: 'Thank you so much for your help.',
      hindi: 'आपकी मदद के लिए बहुत-बहुत धन्यवाद।',
      pronunciation: 'Aapki madad ke liye bahut-bahut dhanyavaad.',
      urdu: 'آپ کی مدد کے لیے بہت بہت شکریہ۔',
      example: 'I finished on time—thank you so much for your help.',
    },
  ],
  'Student & Classroom': [
    {
      english: 'Can you solve this problem step by step?',
      hindi: 'क्या आप इस प्रश्न को चरण-दर-चरण हल कर सकते हैं?',
      pronunciation: 'Kya aap is prashn ko charan-dar-charan hal kar sakte hain?',
      urdu: 'کیا آپ اس سوال کو مرحلہ وار حل کر سکتے ہیں؟',
      example: 'Sir, can you solve this algebra problem step by step?',
    },
    {
      english: 'What is the main difference between these two?',
      hindi: 'इन दोनों के बीच मुख्य अंतर क्या है?',
      pronunciation: 'In dono ke beech mukhya antar kya hai?',
      urdu: 'ان دونوں کے درمیان بنیادی فرق کیا ہے؟',
      example: 'What is the main difference between speed and velocity?',
    },
    {
      english: 'I am preparing notes for tomorrow’s exam.',
      hindi: 'मैं कल की परीक्षा के लिए नोट्स तैयार कर रहा हूँ।',
      pronunciation: 'Main kal ki pariksha ke liye notes taiyaar kar raha hoon.',
      urdu: 'میں کل کے امتحان کے لیے نوٹس تیار کر رہا ہوں۔',
      example: 'Call me later, I am preparing notes for tomorrow’s exam.',
    },
  ],
  'Office & Career': [
    {
      english: 'I will share the updated file shortly.',
      hindi: 'मैं अपडेट की गई फ़ाइल जल्द ही साझा करूँगा।',
      pronunciation: 'Main update ki gayi file jald hi saajha karoonga.',
      urdu: 'میں اپ ڈیٹ کی گئی فائل جلد ہی شیئر کر دوں گا۔',
      example: 'Thanks for the review; I will share the updated file shortly.',
    },
    {
      english: 'Let us schedule a quick call to align.',
      hindi: 'आइए तालमेल के लिए एक छोटी कॉल तय करें।',
      pronunciation: 'Aaiye taalmel ke liye ek chhoti call tay karein.',
      urdu: 'آئیے ہم آہنگی کے لیے ایک مختصر کال طے کرتے ہیں۔',
      example: 'Before launching, let us schedule a quick call to align.',
    },
    {
      english: 'Please let me know your feedback.',
      hindi: 'कृपया अपनी प्रतिक्रिया बताएं।',
      pronunciation: 'Kripya apni pratikriya batayein.',
      urdu: 'براہ کرم اپنی رائے سے آگاہ کریں۔',
      example: 'I have sent the draft—please let me know your feedback.',
    },
  ],
  'Travel & Shopping': [
    {
      english: 'How much does this cost?',
      hindi: 'इसकी कीमत कितनी है?',
      pronunciation: 'Iski keemat kitni hai?',
      urdu: 'اس کی قیمت کتنی ہے؟',
      example: 'Excuse me, how much does this notebook cost?',
    },
    {
      english: 'Which platform does the train depart from?',
      hindi: 'ट्रेन किस प्लेटफॉर्म से रवाना होती है?',
      pronunciation: 'Train kis platform se ravaana hoti hai?',
      urdu: 'ٹرین کس پلیٹ فارم سے روانہ ہوتی ہے؟',
      example: 'Could you tell me which platform the express train departs from?',
    },
  ],
  'Polite & Respectful': [
    {
      english: 'Excuse me, may I ask a quick question?',
      hindi: 'माफ़ कीजिए, क्या मैं एक छोटा सा सवाल पूछ सकता हूँ?',
      pronunciation: 'Maaf kijiye, kya main ek chhota sa sawaal poochh sakta hoon?',
      urdu: 'معاف کیجئے گا، کیا میں ایک مختصر سوال پوچھ سکتا ہوں؟',
      example: 'Excuse me, may I ask a quick question about the schedule?',
    },
    {
      english: 'I appreciate your time and patience.',
      hindi: 'मैं आपके समय और धैर्य की सराहना करता हूँ।',
      pronunciation: 'Main aapke samay aur dhairya ki saraahna karta hoon.',
      urdu: 'میں آپ کے وقت اور صبر کی قدر کرتا ہوں۔',
      example: 'Thank you for waiting—I appreciate your time and patience.',
    },
  ],
};
