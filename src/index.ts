export { ZenBrain, formatContext } from "./brain.ts";
export type { GetContextOptions, ZenBrainConfig } from "./brain.ts";
export { createEmbeddingModel, DEFAULT_EMBEDDING_MODEL } from "./embedding-provider.ts";
export {
  captureShellHistory,
  parseShellHistory,
  summarizeShellHistoryEntry,
} from "./capture/shell-history.ts";
export type {
  ParsedShellHistoryEntry,
  ShellHistoryCaptureResult,
} from "./capture/shell-history.ts";
export { createMcpServer, startMcpServer } from "./mcp/server.ts";
