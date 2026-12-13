import { describe, expect, test } from "vitest";
import { allowedUser, voiceRef } from "../agent/channels/telegram";

describe("telegram channel helpers", () => {
  test("voice note and audio file are recognised", () => {
    expect(voiceRef({ voice: { file_id: "A", duration: 4, mime_type: "audio/ogg" } })).toEqual({ fileId: "A", durationS: 4, mimeType: "audio/ogg" });
    expect(voiceRef({ audio: { file_id: "B" } })).toEqual({ fileId: "B", durationS: null, mimeType: null });
    expect(voiceRef({ text: "hi" })).toBeNull();
  });
  test("allow-list", () => {
    expect(allowedUser("1", "")).toBe(true);
    expect(allowedUser("1", "1, 2")).toBe(true);
    expect(allowedUser("3", "1,2")).toBe(false);
    expect(allowedUser(undefined, "1")).toBe(false);
  });
});
