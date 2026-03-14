#!/usr/bin/env bun
import { Command } from "commander";
import consola from "consola";
import { ZenBrain } from "./brain.ts";
import { captureShellHistory } from "./capture/shell-history.ts";
import { createEmbeddingModel } from "./embedding-provider.ts";
import { startMcpServer } from "./mcp/server.ts";

function createBrain(): ZenBrain {
  return new ZenBrain({
    embeddingModel: createEmbeddingModel(),
  });
}

const program = new Command();

program.name("zenbrain").description("Zenbrain CLI");

program
  .command("capture")
  .description("Capture shell history into the knowledge store")
  .option("--history-file <path>", "Shell history file path")
  .option("--shell <shell>", "Shell type (bash or zsh)")
  .option("--limit <number>", "Only ingest the last N entries")
  .action(async (options: { historyFile?: string; shell?: string; limit?: string }) => {
    const brain = createBrain();
    try {
      const result = await captureShellHistory(brain, {
        historyFile: options.historyFile,
        shell:
          options.shell === "bash" || options.shell === "zsh" ? options.shell : undefined,
        limit: options.limit ? Number.parseInt(options.limit, 10) : undefined,
      });
      consola.success(
        `Captured ${result.ingested} entries from ${result.historyPath} (${result.skipped} skipped)`
      );
    } finally {
      brain.close();
    }
  });

program
  .command("mcp")
  .description("Run the Zenbrain MCP server over stdio")
  .action(async () => {
    const brain = createBrain();
    await startMcpServer(brain);
  });

program
  .command("query")
  .description("Query the combined knowledge and preference context")
  .argument("<query...>", "The query to run")
  .option("--top-k <number>", "Top K knowledge results")
  .option("--preference-top-k <number>", "Top K preference results")
  .option("--no-preferences", "Exclude preference recall from the response")
  .action(
    async (
      queryParts: string[],
      options: {
        topK?: string;
        preferenceTopK?: string;
        preferences?: boolean;
      }
    ) => {
      const brain = createBrain();
      try {
        const context = await brain.getContext(queryParts.join(" "), {
          topK: options.topK ? Number.parseInt(options.topK, 10) : undefined,
          preferenceTopK: options.preferenceTopK
            ? Number.parseInt(options.preferenceTopK, 10)
            : undefined,
          includePreferences: options.preferences,
        });
        consola.log(context);
      } finally {
        brain.close();
      }
    }
  );

program.parseAsync(process.argv).catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  consola.error(message);
  process.exit(1);
});
