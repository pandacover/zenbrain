import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import consola from "consola";
import { z } from "zod";
import { ZenBrain } from "../brain.ts";

export interface ParsedShellHistoryEntry {
  command: string;
  timestamp?: string;
}

export interface ShellHistoryCaptureResult {
  historyPath: string;
  scanned: number;
  ingested: number;
  skipped: number;
  statePath: string;
}

const captureOptionsSchema = z.object({
  historyFile: z.string().optional(),
  shell: z.enum(["bash", "zsh"]).optional(),
  limit: z.number().int().positive().optional(),
  stateFile: z.string().optional(),
});

function resolveHomeDir(): string {
  return process.env.HOME || process.env.USERPROFILE || process.cwd();
}

function ensureDir(path: string): void {
  const parentDir = dirname(path);
  if (!existsSync(parentDir)) {
    mkdirSync(parentDir, { recursive: true });
  }
}

function detectShell(explicitShell?: "bash" | "zsh"): "bash" | "zsh" {
  if (explicitShell) return explicitShell;
  return process.env.SHELL?.includes("zsh") ? "zsh" : "bash";
}

function defaultHistoryPath(shell: "bash" | "zsh"): string {
  return resolve(join(resolveHomeDir(), shell === "zsh" ? ".zsh_history" : ".bash_history"));
}

function toIsoTimestamp(value: string): string | undefined {
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return undefined;
  return new Date(seconds * 1000).toISOString();
}

export function parseShellHistory(content: string): ParsedShellHistoryEntry[] {
  const lines = content.split(/\r?\n/);
  const entries: ParsedShellHistoryEntry[] = [];
  let pendingBashTimestamp: string | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;

    const zshMatch = line.match(/^: (\d+):\d+;(.*)$/);
    if (zshMatch) {
      const command = zshMatch[2]?.trim();
      if (command) {
        entries.push({
          command,
          timestamp: toIsoTimestamp(zshMatch[1]),
        });
      }
      continue;
    }

    const bashTimestampMatch = line.match(/^#(\d{10,})$/);
    if (bashTimestampMatch) {
      pendingBashTimestamp = toIsoTimestamp(bashTimestampMatch[1]);
      continue;
    }

    const command = line.trim();
    if (!command) continue;

    entries.push({
      command,
      timestamp: pendingBashTimestamp,
    });
    pendingBashTimestamp = undefined;
  }

  return entries;
}

export function summarizeShellHistoryEntry(entry: ParsedShellHistoryEntry): string {
  const when = entry.timestamp ? ` at ${entry.timestamp}` : "";
  return `Shell activity${when}: Ran \`${entry.command}\`.`;
}

function readHashes(statePath: string): Set<string> {
  if (!existsSync(statePath)) return new Set<string>();

  try {
    const contents = readFileSync(statePath, "utf8");
    const parsed = JSON.parse(contents) as { hashes?: string[] };
    return new Set(parsed.hashes ?? []);
  } catch {
    return new Set<string>();
  }
}

function writeHashes(statePath: string, hashes: Set<string>): void {
  ensureDir(statePath);
  writeFileSync(
    statePath,
    JSON.stringify({ hashes: Array.from(hashes) }, null, 2),
    "utf8"
  );
}

function hashEntry(entry: ParsedShellHistoryEntry): string {
  return createHash("sha256")
    .update(`${entry.timestamp ?? "no-ts"}:${entry.command}`)
    .digest("hex");
}

export async function captureShellHistory(
  brain: ZenBrain,
  options: {
    historyFile?: string;
    shell?: "bash" | "zsh";
    limit?: number;
    stateFile?: string;
  } = {}
): Promise<ShellHistoryCaptureResult> {
  const parsedOptions = captureOptionsSchema.parse(options);
  const shell = detectShell(parsedOptions.shell);
  const historyPath = resolve(parsedOptions.historyFile ?? defaultHistoryPath(shell));
  const statePath = resolve(
    parsedOptions.stateFile ?? join(brain.storagePath, "state", "shell-history.json")
  );

  if (!existsSync(historyPath)) {
    consola.warn(`Shell history file not found: ${historyPath}`);
    return {
      historyPath,
      scanned: 0,
      ingested: 0,
      skipped: 0,
      statePath,
    };
  }

  const content = readFileSync(historyPath, "utf8");
  let entries = parseShellHistory(content);
  if (parsedOptions.limit != null) {
    entries = entries.slice(-parsedOptions.limit);
  }

  const seenHashes = readHashes(statePath);
  let ingested = 0;
  let skipped = 0;

  for (const entry of entries) {
    const entryHash = hashEntry(entry);
    if (seenHashes.has(entryHash)) {
      skipped += 1;
      continue;
    }

    await brain.addKnowledgeDocument(summarizeShellHistoryEntry(entry), {
      source: "shell-history",
      command: entry.command,
      timestamp: entry.timestamp ?? null,
      historyPath,
      hash: entryHash,
    });

    seenHashes.add(entryHash);
    ingested += 1;
  }

  writeHashes(statePath, seenHashes);

  consola.info(
    `Shell history capture complete: ${ingested} ingested, ${skipped} skipped, ${entries.length} scanned`
  );

  return {
    historyPath,
    scanned: entries.length,
    ingested,
    skipped,
    statePath,
  };
}
