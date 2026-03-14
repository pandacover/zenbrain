import { describe, expect, test } from "bun:test";
import {
  parseShellHistory,
  summarizeShellHistoryEntry,
} from "../src/capture/shell-history.ts";

describe("parseShellHistory", () => {
  test("parses zsh extended history entries", () => {
    const entries = parseShellHistory(": 1710000000:0;bun add zod\n: 1710000100:0;git status\n");

    expect(entries).toHaveLength(2);
    expect(entries[0]?.command).toBe("bun add zod");
    expect(entries[0]?.timestamp).toContain("2024");
  });

  test("parses bash timestamp entries", () => {
    const entries = parseShellHistory("#1710000000\nbun test\n#1710000100\ngit status\n");

    expect(entries).toHaveLength(2);
    expect(entries[1]?.command).toBe("git status");
    expect(entries[1]?.timestamp).toBeDefined();
  });

  test("keeps plain history lines without timestamps", () => {
    const entries = parseShellHistory("bun install\nbun test\n");

    expect(entries).toEqual([
      { command: "bun install", timestamp: undefined },
      { command: "bun test", timestamp: undefined },
    ]);
  });
});

describe("summarizeShellHistoryEntry", () => {
  test("formats a natural-language summary", () => {
    const summary = summarizeShellHistoryEntry({
      command: "bun add convex",
      timestamp: "2026-03-14T10:00:00.000Z",
    });

    expect(summary).toContain("Shell activity");
    expect(summary).toContain("bun add convex");
    expect(summary).toContain("2026-03-14T10:00:00.000Z");
  });
});
