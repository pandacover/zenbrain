import type { EmbeddingModel } from "ai";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { PreferenceStore, type Preference, type RetrievedPreference } from "zenpreference";
import { ZenRag, type RetrievedDocument } from "zenrag";

const DEFAULT_STORAGE_DIR = ".zenbrain";
const DEFAULT_KNOWLEDGE_FILE = "knowledge.db";
const DEFAULT_PREFERENCES_FILE = "preferences.db";
const DEFAULT_CONTEXT_TOP_K = 5;
const DEFAULT_PREFERENCE_TOP_K = 3;
const DEFAULT_KNOWN_PREFERENCE_KEYS = [
  "theme",
  "packageManager",
  "language",
  "runtime",
  "framework",
  "style",
  "conventions",
];

const configSchema = z.object({
  embeddingModel: z.custom<EmbeddingModel>((value) => value != null, {
    message: "embeddingModel is required",
  }),
  storagePath: z.string().optional(),
  knowledgePath: z.string().optional(),
  preferencesPath: z.string().optional(),
  knownPreferenceKeys: z.array(z.string().min(1)).optional(),
  topK: z.number().int().positive().optional(),
});

const getContextOptionsSchema = z.object({
  topK: z.number().int().positive().optional(),
  preferenceTopK: z.number().int().positive().optional(),
  includePreferences: z.boolean().optional(),
});

export interface ZenBrainConfig {
  embeddingModel: EmbeddingModel;
  storagePath?: string;
  knowledgePath?: string;
  preferencesPath?: string;
  knownPreferenceKeys?: string[];
  topK?: number;
}

export interface GetContextOptions {
  topK?: number;
  preferenceTopK?: number;
  includePreferences?: boolean;
}

function resolveHomeDir(): string {
  return process.env.HOME || process.env.USERPROFILE || process.cwd();
}

function resolveStoragePath(storagePath?: string): string {
  return resolve(storagePath ?? join(resolveHomeDir(), DEFAULT_STORAGE_DIR));
}

function ensureParentDir(filePath: string): void {
  const parentDir = dirname(filePath);
  if (!existsSync(parentDir)) {
    mkdirSync(parentDir, { recursive: true });
  }
}

export class ZenBrain {
  readonly storagePath: string;
  readonly knowledgePath: string;
  readonly preferencesPath: string;
  readonly rag: ZenRag;
  readonly preferences: PreferenceStore;

  private readonly topK: number;

  constructor(rawConfig: ZenBrainConfig) {
    const config = configSchema.parse(rawConfig);
    this.storagePath = resolveStoragePath(config.storagePath);
    this.knowledgePath = resolve(
      config.knowledgePath ?? join(this.storagePath, DEFAULT_KNOWLEDGE_FILE)
    );
    this.preferencesPath = resolve(
      config.preferencesPath ?? join(this.storagePath, DEFAULT_PREFERENCES_FILE)
    );
    this.topK = config.topK ?? DEFAULT_CONTEXT_TOP_K;

    ensureParentDir(this.knowledgePath);
    ensureParentDir(this.preferencesPath);

    this.rag = new ZenRag({
      embeddingModel: config.embeddingModel,
      filePath: this.knowledgePath,
    });

    this.preferences = new PreferenceStore({
      embeddingModel: config.embeddingModel,
      filePath: this.preferencesPath,
      knownKeys: config.knownPreferenceKeys ?? DEFAULT_KNOWN_PREFERENCE_KEYS,
    });
  }

  async storePreference(preference: Preference): Promise<void> {
    await this.preferences.add(preference);
  }

  async recallPreferences(query: string, topK?: number): Promise<RetrievedPreference[]> {
    return this.preferences.getRelevant(query, topK);
  }

  async getPreference(key: string): Promise<RetrievedPreference | null> {
    return this.preferences.getByKey(key);
  }

  async addKnowledge(documents: string[]): Promise<void> {
    await this.rag.addDocuments(documents);
  }

  async addKnowledgeDocument(
    document: string,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    await this.rag.addDocument(document, metadata);
  }

  async retrieveKnowledge(query: string, topK?: number): Promise<RetrievedDocument[]> {
    return this.rag.retrieve(query, topK);
  }

  async getContext(query: string, options: GetContextOptions = {}): Promise<string> {
    const parsedOptions = getContextOptionsSchema.parse(options);
    const topK = parsedOptions.topK ?? this.topK;
    const preferenceTopK = parsedOptions.preferenceTopK ?? DEFAULT_PREFERENCE_TOP_K;
    const includePreferences = parsedOptions.includePreferences ?? true;

    const [knowledge, preferences] = await Promise.all([
      this.retrieveKnowledge(query, topK),
      includePreferences ? this.recallPreferences(query, preferenceTopK) : [],
    ]);

    return formatContext({
      query,
      knowledge,
      preferences,
    });
  }

  close(): void {
    this.rag.close();
    this.preferences.close();
  }
}

export function formatContext(input: {
  query: string;
  knowledge: RetrievedDocument[];
  preferences: RetrievedPreference[];
}): string {
  const sections: string[] = [`Query: ${input.query}`];

  if (input.preferences.length > 0) {
    sections.push(
      [
        "Preferences:",
        ...input.preferences.map(
          (preference) =>
            `- ${preference.key}=${preference.value}${preference.category ? ` (${preference.category})` : ""}: ${preference.content}`
        ),
      ].join("\n")
    );
  }

  if (input.knowledge.length > 0) {
    sections.push(
      [
        "Knowledge:",
        ...input.knowledge.map(
          (document, index) =>
            `- [${index + 1}] ${document.content}${document.similarity != null ? ` (similarity: ${document.similarity.toFixed(3)})` : ""}`
        ),
      ].join("\n")
    );
  }

  if (input.preferences.length === 0 && input.knowledge.length === 0) {
    sections.push("No relevant context found.");
  }

  return sections.join("\n\n");
}
