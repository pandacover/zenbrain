# zenbrain

An AI brain that combines [zenrag](https://github.com/pandacover/zenrag) and [zenpreference](https://github.com/pandacover/zenpreference) for knowledge retrieval and preference recall. Includes an MCP server and CLI.

[![npm](https://img.shields.io/npm/v/zenbrain)](https://www.npmjs.com/package/zenbrain)

## Features

- **Unified context** — Combines knowledge (RAG) and preferences in one `getContext` call
- **MCP server** — Model Context Protocol server for Cursor and other AI tools
- **CLI** — `zenbrain` for capture, query, and MCP
- **Shell history capture** — Summarize and index shell history for context

## Installation

```bash
bun add zenbrain
```

Set `OPENROUTER_API_KEY` in your environment for embeddings.

## Usage

```typescript
import { ZenBrain, createEmbeddingModel } from "zenbrain";

const embeddingModel = createEmbeddingModel(); // uses OPENROUTER_API_KEY
const brain = new ZenBrain({ embeddingModel });

// Add knowledge
await brain.addKnowledge(["Your document content here..."]);

// Store preferences
await brain.storePreference({
  key: "packageManager",
  value: "bun",
  content: "Uses bun for package management",
});

// Get combined context for a query
const context = await brain.getContext("How should I run tests?");
```

## CLI

```bash
zenbrain capture    # Capture shell history
zenbrain query      # Query knowledge and preferences
zenbrain mcp        # Start MCP server
```

## MCP

Add zenbrain to your MCP config (e.g. Cursor) to expose `brain_retrieve`, `brain_get_context`, `brain_store_preference`, and related tools.

## License

MIT
