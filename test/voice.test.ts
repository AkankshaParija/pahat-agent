import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import { _clearAudioCacheForTests, audioCacheKey, checkSpokenScript, sarvamSTT, speakToTelegram, telegramDownload, plainWords } from "../agent/lib/voice";

process.env.PAHAT_AUDIO_CACHE_DIR = mkdtempSync(join(tmpdir(), "pahat-test-"));

describe("spoken script rules", () => {
  test("good Marathi script passes", () => {
    const s = "रमेशभाऊ, आज टोमॅटो तोडा. आज फवारणी नको, वारा जोरात आहे. सह्याद्री मंडईत विका, साधारण पंधरा हजार रुपये. बोली अकरा रुपये किलोपेक्षा कमी आली, तर अर्धाच माल विका.";
    expect(checkSpokenScript(s)).toMatchObject({ ok: true });
  });
  test("digits, ₹ and emoji fail", () => {
    const c = checkSpokenScript("⚠️ विक्री ₹15,000. १२ किलो");
    expect(c.ok).toBe(false);
    expect(c.problems.join(" ")).toMatch(/digits/);
    expect(c.problems.join(" ")).toMatch(/₹/);
    expect(c.problems.join(" ")).toMatch(/emoji/);
  });
  test("too long fails", () => {
    expect(checkSpokenScript(Array(150).fill("शब्द").join(" ")).problems.join(" ")).toMatch(/too long/);
  });
  test("cache key is stable and script-dependent", () => {
    expect(audioCacheKey("a", "mr", "x", "opus")).toBe(audioCacheKey(" a ", "mr", "x", "opus"));
    expect(audioCacheKey("a", "mr", "x", "opus")).not.toBe(audioCacheKey("b", "mr", "x", "opus"));
  });
});

type Call = { url: string; init?: RequestInit };
function fakeFetch(handler: (url: string, init?: RequestInit) => Response) {
  const calls: Call[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as typeof fetch;
  return { f, calls };
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

describe("voice out (fake network)", () => {
  beforeEach(() => _clearAudioCacheForTests());

  test("TTS opus → sendVoice, then a replay is served from cache", async () => {
    const { f, calls } = fakeFetch((url) =>
      url.includes("text-to-speech") ? json({ audios: [Buffer.from("OGGDATA").toString("base64")] }) : json({ ok: true, result: { message_id: 7 } }),
    );
    const script = "रमेशभाऊ, आज टोमॅटो तोडा. " + Math.random();
    const a = await speakToTelegram({ script, lang: "mr", chatId: "42", sarvamKey: "k", botToken: "t", fetchImpl: f });
    expect(a).toMatchObject({ method: "sendVoice", cacheHit: false, messageId: "7" });
    const tts = JSON.parse(String(calls[0].init!.body));
    expect(tts).toMatchObject({ target_language_code: "mr-IN", model: "bulbul:v4-flash", output_audio_codec: "opus" });
    expect((calls[0].init!.headers as Record<string, string>)["api-subscription-key"]).toBe("k");
    expect(calls[1].url).toMatch(/\/bott\/sendVoice$/);
    const b = await speakToTelegram({ script, lang: "mr", chatId: "42", sarvamKey: "k", botToken: "t", fetchImpl: f });
    expect(b.cacheHit).toBe(true);
    expect(calls.filter((c) => c.url.includes("text-to-speech"))).toHaveLength(1);
  });

  test("sendVoice fails → MP3 via sendAudio", async () => {
    const { f, calls } = fakeFetch((url) => {
      if (url.includes("text-to-speech")) return json({ audios: [Buffer.from("X").toString("base64")] });
      if (url.endsWith("/sendVoice")) return json({ ok: false, description: "Bad Request: wrong file type" }, 400);
      return json({ ok: true, result: { message_id: 9 } });
    });
    const r = await speakToTelegram({ script: "नमस्कार " + Math.random(), lang: "mr", chatId: "42", sarvamKey: "k", botToken: "t", fetchImpl: f });
    expect(r.method).toBe("sendAudio");
    expect(r.fellBackBecause).toMatch(/wrong file type/);
    const mp3Call = calls.filter((c) => c.url.includes("text-to-speech"))[1];
    expect(JSON.parse(String(mp3Call.init!.body)).output_audio_codec).toBe("mp3");
  });
});

describe("voice in (fake network)", () => {
  test("Telegram getFile + download, then Sarvam STT", async () => {
    const { f, calls } = fakeFetch((url) => {
      if (url.includes("/getFile")) return json({ ok: true, result: { file_path: "voice/file_1.oga" } });
      if (url.includes("/file/bot")) return new Response(new Uint8Array([1, 2, 3]));
      return json({ transcript: " आज फवारणी करू का? ", language_code: "mr-IN" });
    });
    const dl = await telegramDownload({ fileId: "abc", botToken: "t", fetchImpl: f });
    expect(dl.bytes.length).toBe(3);
    const r = await sarvamSTT({ audio: dl.bytes, filename: "v.ogg", mediaType: "audio/ogg", lang: "auto", apiKey: "k", fetchImpl: f });
    expect(r).toEqual({ transcript: "आज फवारणी करू का?", languageCode: "mr-IN" });
    const form = calls[2].init!.body as FormData;
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("language_code")).toBe("unknown");
  });
});

describe("plainWords", () => {
  test("keeps our jargon out of what he hears", () => {
    expect(plainWords("अकरा रुपयांच्या ट्रिप वायरपेक्षा कमी", "mr")).toBe("अकरा रुपयांच्या मर्यादेपेक्षा कमी");
    expect(plainWords("ट्रिपवायर लक्षात ठेवा", "mr")).toBe("मर्यादा लक्षात ठेवा");
    expect(plainWords("ट्रिपवायर से कम", "hi")).toBe("सीमा से कम");
  });
});
