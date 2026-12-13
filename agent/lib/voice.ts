/**
 * Voice in/out: Sarvam AI speech-to-text and text-to-speech, Telegram Bot API
 * file download and sendVoice / sendAudio. Pure functions with an injectable
 * fetch so tests never touch the network.
 *
 * UNTESTED LIVE (no keys in the build environment). Request field names follow
 * PLAN.md section 4b (Sarvam docs read on 12 Dec); verify them in MORNING.md.
 */
import { createHash } from "node:crypto";

type Fetch = typeof fetch;
const SARVAM = "https://api.sarvam.ai";
const TG = "https://api.telegram.org";

export type VoiceLang = "mr" | "hi";
export const LANG_CODE: Record<VoiceLang, string> = { mr: "mr-IN", hi: "hi-IN" };
/** Default Sarvam voices. ASSUMPTION: names from PLAN.md; check in the morning. */
export const DEFAULT_SPEAKER: Record<VoiceLang, string | undefined> = {
  mr: process.env.SARVAM_SPEAKER_MR ?? "nilesh_mr_conversation",
  hi: process.env.SARVAM_SPEAKER_HI,
};
export const TTS_MODEL = "bulbul:v4-flash";
export const STT_MODEL = "saaras:v4";

// ---------------------------------------------------------------- spoken script

export interface ScriptCheck {
  ok: boolean;
  problems: string[];
  words: number;
  /** Rough duration at ~2.2 words/second. */
  estSeconds: number;
}

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{26A0}]/u;

/** Spoken-script rules: numbers in words, no symbols/emoji, under ~40 s. */
export function checkSpokenScript(script: string): ScriptCheck {
  const problems: string[] = [];
  if (/[0-9०-९]/.test(script)) problems.push("contains digits: write numbers in words");
  if (/[₹%/]/.test(script)) problems.push("contains ₹, % or /: say rupees, percent, per");
  if (EMOJI.test(script)) problems.push("contains emoji or symbols");
  if (/^\s*([-*•]|\d+\.)\s/m.test(script)) problems.push("contains a list: speak in sentences");
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  const estSeconds = Math.round(words / 2.2);
  if (estSeconds > 45) problems.push(`too long: about ${estSeconds} s, keep it under 40 s (~85 words)`);
  if (!script.trim()) problems.push("empty");
  return { ok: problems.length === 0, problems, words, estSeconds };
}

export function audioCacheKey(script: string, lang: VoiceLang, speaker: string | undefined, codec: string): string {
  return createHash("sha256").update(`${TTS_MODEL}|${lang}|${speaker ?? ""}|${codec}|${script.trim()}`).digest("hex").slice(0, 32);
}

// ---------------------------------------------------------------- Sarvam

export async function sarvamTTS(args: {
  text: string;
  lang: VoiceLang;
  codec: "opus" | "mp3";
  apiKey: string;
  speaker?: string;
  fetchImpl?: Fetch;
  signal?: AbortSignal;
}): Promise<Uint8Array> {
  const body: Record<string, unknown> = {
    text: args.text,
    target_language_code: LANG_CODE[args.lang],
    model: TTS_MODEL,
    output_audio_codec: args.codec,
    // Telegram voice bubbles want OGG/Opus at 48 kHz.
    speech_sample_rate: args.codec === "opus" ? 48000 : 24000,
  };
  if (args.speaker) body.speaker = args.speaker;
  const res = await (args.fetchImpl ?? fetch)(`${SARVAM}/text-to-speech`, {
    method: "POST",
    headers: { "api-subscription-key": args.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: args.signal,
  });
  if (!res.ok) throw new Error(`sarvam tts: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { audios?: string[] };
  const b64 = j.audios?.[0];
  if (!b64) throw new Error("sarvam tts: no audio in response");
  return new Uint8Array(Buffer.from(b64, "base64"));
}

export async function sarvamSTT(args: {
  audio: Uint8Array;
  filename: string;
  mediaType: string;
  lang: VoiceLang | "auto";
  apiKey: string;
  fetchImpl?: Fetch;
  signal?: AbortSignal;
}): Promise<{ transcript: string; languageCode: string | null }> {
  const form = new FormData();
  form.append("file", new Blob([args.audio.slice()], { type: args.mediaType }), args.filename);
  form.append("model", STT_MODEL);
  form.append("language_code", args.lang === "auto" ? "unknown" : LANG_CODE[args.lang]);
  const res = await (args.fetchImpl ?? fetch)(`${SARVAM}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": args.apiKey },
    body: form,
    signal: args.signal,
  });
  if (!res.ok) throw new Error(`sarvam stt: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { transcript?: string; language_code?: string };
  return { transcript: (j.transcript ?? "").trim(), languageCode: j.language_code ?? null };
}

// ---------------------------------------------------------------- Telegram

export async function telegramDownload(args: { fileId: string; botToken: string; fetchImpl?: Fetch; signal?: AbortSignal }): Promise<{ bytes: Uint8Array; filePath: string }> {
  const f = args.fetchImpl ?? fetch;
  const meta = await f(`${TG}/bot${args.botToken}/getFile?file_id=${encodeURIComponent(args.fileId)}`, { signal: args.signal });
  const mj = (await meta.json()) as { ok: boolean; result?: { file_path?: string }; description?: string };
  if (!mj.ok || !mj.result?.file_path) throw new Error(`telegram getFile failed: ${mj.description ?? meta.status}`);
  const file = await f(`${TG}/file/bot${args.botToken}/${mj.result.file_path}`, { signal: args.signal });
  if (!file.ok) throw new Error(`telegram file download: HTTP ${file.status}`);
  return { bytes: new Uint8Array(await file.arrayBuffer()), filePath: mj.result.file_path };
}

export async function telegramSendAudio(args: {
  method: "sendVoice" | "sendAudio";
  chatId: string;
  audio: Uint8Array;
  botToken: string;
  caption?: string;
  fetchImpl?: Fetch;
  signal?: AbortSignal;
}): Promise<{ messageId: string | null }> {
  const form = new FormData();
  form.append("chat_id", args.chatId);
  const isVoice = args.method === "sendVoice";
  form.append(isVoice ? "voice" : "audio", new Blob([args.audio.slice()], { type: isVoice ? "audio/ogg" : "audio/mpeg" }), isVoice ? "pahat.ogg" : "pahat.mp3");
  if (args.caption) form.append("caption", args.caption.slice(0, 1000));
  const res = await (args.fetchImpl ?? fetch)(`${TG}/bot${args.botToken}/${args.method}`, { method: "POST", body: form, signal: args.signal });
  const j = (await res.json()) as { ok: boolean; result?: { message_id?: number }; description?: string };
  if (!j.ok) throw new Error(`telegram ${args.method} failed: ${j.description ?? res.status}`);
  return { messageId: j.result?.message_id != null ? String(j.result.message_id) : null };
}

// ---------------------------------------------------------------- send with fallback + cache

const memCache = new Map<string, Uint8Array>();

async function cached(key: string, make: () => Promise<Uint8Array>): Promise<{ audio: Uint8Array; cacheHit: boolean }> {
  const hit = memCache.get(key);
  if (hit) return { audio: hit, cacheHit: true };
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const fs = await import("node:fs/promises");
  const dir = process.env.PAHAT_AUDIO_CACHE_DIR ?? join(tmpdir(), "pahat-audio-cache");
  const path = join(dir, `${key}.bin`);
  try {
    const disk = new Uint8Array(await fs.readFile(path));
    memCache.set(key, disk);
    return { audio: disk, cacheHit: true };
  } catch {
    /* miss */
  }
  const audio = await make();
  memCache.set(key, audio);
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path, audio);
  } catch {
    /* best effort */
  }
  return { audio, cacheHit: false };
}

/**
 * Speak `script` in `lang` and send it to the Telegram chat as a voice bubble
 * (OGG/Opus via sendVoice). If that fails, fall back to MP3 via sendAudio.
 * Audio is cached by a hash of the script, so a replayed demo costs nothing.
 */
export async function speakToTelegram(args: {
  script: string;
  lang: VoiceLang;
  chatId: string;
  sarvamKey: string;
  botToken: string;
  fetchImpl?: Fetch;
  signal?: AbortSignal;
}): Promise<{ method: "sendVoice" | "sendAudio"; cacheHit: boolean; messageId: string | null; fellBackBecause?: string }> {
  const speaker = DEFAULT_SPEAKER[args.lang];
  const common = { text: args.script, lang: args.lang, apiKey: args.sarvamKey, speaker, fetchImpl: args.fetchImpl, signal: args.signal };
  try {
    const { audio, cacheHit } = await cached(audioCacheKey(args.script, args.lang, speaker, "opus"), () => sarvamTTS({ ...common, codec: "opus" }));
    const r = await telegramSendAudio({ method: "sendVoice", chatId: args.chatId, audio, botToken: args.botToken, fetchImpl: args.fetchImpl, signal: args.signal });
    return { method: "sendVoice", cacheHit, messageId: r.messageId };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    const { audio, cacheHit } = await cached(audioCacheKey(args.script, args.lang, speaker, "mp3"), () => sarvamTTS({ ...common, codec: "mp3" }));
    const r = await telegramSendAudio({ method: "sendAudio", chatId: args.chatId, audio, botToken: args.botToken, fetchImpl: args.fetchImpl, signal: args.signal });
    return { method: "sendAudio", cacheHit, messageId: r.messageId, fellBackBecause: why };
  }
}

export function _clearAudioCacheForTests(): void {
  memCache.clear();
}

/**
 * "Tripwire" is our word, not the farmer's. The prompt says not to use it, and a
 * small model still slipped it into a voice script, so it is replaced in code.
 */
export function plainWords(script: string, lang: VoiceLang): string {
  const limit = lang === "mr" ? "मर्यादे" : "सीमा";
  return script
    .replace(/ट्रिप\s?वायर(?=पेक्षा)/g, limit)
    .replace(/ट्रिप\s?वायर/g, lang === "mr" ? "मर्यादा" : "सीमा")
    .replace(/trip\s?wire/gi, "limit");
}
