/**
 * Which language is he writing in? Decided in code, because small models drift
 * back into Marathi whatever the prompt says. Returns null when unsure.
 */
export type Lang = "mr" | "hi" | "hinglish" | "en";

const MARATHI = /(आहे|आहेत|नाही|काय|मध्ये|सांगा|करू का|नको|कधी|कुठे|मला|तोडू|विकू|का\?|ला\s|चा\s|ची\s|चे\s)/g;
const HINDI = /(है|हैं|में|क्या|नहीं|जाऊँ|जाऊं|करूँ|करूं|बेचूँ|बेचूं|चाहिए|कब|कहाँ|\sया\s|मुझे|को\s)/g;
const HINGLISH = /\b(hai|hain|kya|kyun|kyu|nahi|nahin|karu|karun|karunga|karungi|raha|rahi|mil|wahan|yahan|baarish|barish|hogi|hoga|mai|main|mein|bechu|bechun|chahiye|aaj|kal|mat|batao|agle|hafte|pakka|ruk|jau|jaun|abhi|kitna|kab|toh|bhi|aadha|becho|bhav|dawa|paani)\b/gi;

export function detectLanguage(message: string): Lang | null {
  if (/\b(answer|reply|respond|speak) in english\b/i.test(message)) return "en";
  // eve's own notes about background tasks are not him speaking.
  // Task results, task lists and commands such as /start arrive as "user" messages too.
  if (/^\s*(\[Tasks\]|<task_result|#*\s*Tasks\s*\n|\/\w+)/.test(message)) return null;
  // Drop context tags and quoted forwards: they are not his own words.
  const own = message
    .replace(/<telegram_context>[\s\S]*?<\/telegram_context>/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/["“][^"”]*["”]/g, " ")
    .trim();
  if (!own) return null;
  if (/[ऀ-ॿ]/.test(own)) {
    const mr = own.match(MARATHI)?.length ?? 0;
    const hi = own.match(HINDI)?.length ?? 0;
    return mr === hi ? null : mr > hi ? "mr" : "hi";
  }
  if (!/[a-z]{2}/i.test(own)) return null;
  return (own.match(HINGLISH)?.length ?? 0) >= 2 ? "hinglish" : "en";
}

export const LANGUAGE_RULE: Record<Lang, string> = {
  mr: "His latest message is in MARATHI. Write the whole reply in Marathi (आहे, नको, विका) using Devanagari. No English sentences, even though tool results and task notes are in English: translate them.",
  hi: "His latest message is in HINDI. Write the whole reply in Hindi (है, में, दवा, मंडी). No Marathi words. Address him as \"रमेश भाऊ\" or by name, in Hindi.",
  hinglish: "His latest message is in HINGLISH. Write the whole reply in Hinglish using ROMAN letters only, for example \"Spray mat karo, hawa tez hai.\" No Devanagari at all. Translate any tool text.",
  en: "His latest message is in ENGLISH. Write the whole reply in English. No Devanagari at all. Translate any tool text.",
};

/** Language of a voice note, from Sarvam's code such as "hi-IN". */
export function spokenLanguage(code: string | null): "mr" | "hi" | null {
  if (code?.startsWith("hi")) return "hi";
  if (code?.startsWith("mr")) return "mr";
  return null;
}
