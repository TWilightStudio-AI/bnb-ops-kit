import { describe, expect, it } from "vitest";
import { guardBnbReply, parseBnbReplyPriority } from "../src/bnb";

describe("bnb shared guardrails", () => {
  it("guards replies correctly", () => {
    expect(guardBnbReply("退房是隔日上午 11:00 以前。")).toEqual({ ok: true });
    expect(guardBnbReply("密碼是 5678 喔")).toMatchObject({ ok: false, reason: "password_pattern" });
    expect(guardBnbReply("大門密碼輸入 2468# 即可進入")).toMatchObject({ ok: false, reason: "door_code_pattern" });
    expect(guardBnbReply("a".repeat(1501))).toMatchObject({ ok: false, reason: "too_long" });
  });

  it("normalizes the reply priority list", () => {
    expect(parseBnbReplyPriority(" Uone, , Utwo ")).toEqual(["Uone", "Utwo"]);
    expect(parseBnbReplyPriority("Uone,Uone,Utwo")).toEqual(["Uone", "Utwo"]);
    expect(parseBnbReplyPriority(null)).toEqual([]);
  });
});
