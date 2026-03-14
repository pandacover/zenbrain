import { Server } from "@modelcontextprotocol/sdk/server";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import consola from "consola";
import { z } from "zod";
import { ZenBrain } from "../brain.ts";

const storePreferenceSchema = z.object({
  key: z.string().min(1),
  value: z.string().min(1),
  category: z.string().optional(),
  content: z.string().min(1),
});

const recallPreferenceSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().positive().optional(),
});

const getPreferenceSchema = z.object({
  key: z.string().min(1),
});

const addKnowledgeSchema = z.object({
  documents: z.array(z.string().min(1)).min(1),
});

const retrieveSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().positive().optional(),
});

const getContextSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().positive().optional(),
  preferenceTopK: z.number().int().positive().optional(),
  includePreferences: z.boolean().optional(),
});

function textContent(text: string) {
  return [{ type: "text" as const, text }];
}

function validationMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join("; ");
}

export function createMcpServer(brain: ZenBrain): Server {
  const server = new Server(
    {
      name: "zenbrain",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: "brain_store_preference",
        description: "Store a user preference for later exact or semantic recall.",
        inputSchema: {
          type: "object",
          properties: {
            key: { type: "string" },
            value: { type: "string" },
            category: { type: "string" },
            content: { type: "string" },
          },
          required: ["key", "value", "content"],
        },
      },
      {
        name: "brain_recall_preference",
        description: "Recall relevant preferences by semantic search or known key.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string" },
            topK: { type: "number" },
          },
          required: ["query"],
        },
      },
      {
        name: "brain_get_preference",
        description: "Get a preference by exact key.",
        inputSchema: {
          type: "object",
          properties: {
            key: { type: "string" },
          },
          required: ["key"],
        },
      },
      {
        name: "brain_add_knowledge",
        description: "Add one or more knowledge documents to the RAG store.",
        inputSchema: {
          type: "object",
          properties: {
            documents: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["documents"],
        },
      },
      {
        name: "brain_retrieve",
        description: "Retrieve semantically relevant knowledge documents.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string" },
            topK: { type: "number" },
          },
          required: ["query"],
        },
      },
      {
        name: "brain_get_context",
        description: "Retrieve combined knowledge and preference context for a query.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string" },
            topK: { type: "number" },
            preferenceTopK: { type: "number" },
            includePreferences: { type: "boolean" },
          },
          required: ["query"],
        },
      },
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      switch (name) {
        case "brain_store_preference": {
          const input = storePreferenceSchema.parse(args);
          await brain.storePreference(input);
          return {
            content: textContent(`Stored preference: ${input.key}=${input.value}`),
          };
        }

        case "brain_recall_preference": {
          const input = recallPreferenceSchema.parse(args);
          const preferences = await brain.recallPreferences(input.query, input.topK);
          if (preferences.length === 0) {
            return { content: textContent("No relevant preferences found.") };
          }

          const text = preferences
            .map(
              (preference) =>
                `- ${preference.key}=${preference.value}${preference.category ? ` (${preference.category})` : ""}: ${preference.content}`
            )
            .join("\n");

          return { content: textContent(text) };
        }

        case "brain_get_preference": {
          const input = getPreferenceSchema.parse(args);
          const preference = await brain.getPreference(input.key);
          if (!preference) {
            return {
              content: textContent(`No preference found for key: ${input.key}`),
            };
          }

          return {
            content: textContent(
              `${preference.key}=${preference.value}${preference.category ? ` (${preference.category})` : ""}: ${preference.content}`
            ),
          };
        }

        case "brain_add_knowledge": {
          const input = addKnowledgeSchema.parse(args);
          await brain.addKnowledge(input.documents);
          return {
            content: textContent(`Stored ${input.documents.length} knowledge document(s).`),
          };
        }

        case "brain_retrieve": {
          const input = retrieveSchema.parse(args);
          const documents = await brain.retrieveKnowledge(input.query, input.topK);
          if (documents.length === 0) {
            return { content: textContent("No relevant knowledge found.") };
          }

          const text = documents
            .map(
              (document, index) =>
                `- [${index + 1}] ${document.content}${document.similarity != null ? ` (similarity: ${document.similarity.toFixed(3)})` : ""}`
            )
            .join("\n");

          return { content: textContent(text) };
        }

        case "brain_get_context": {
          const input = getContextSchema.parse(args);
          const context = await brain.getContext(input.query, {
            topK: input.topK,
            preferenceTopK: input.preferenceTopK,
            includePreferences: input.includePreferences,
          });
          return { content: textContent(context) };
        }

        default:
          return {
            content: textContent(`Unknown tool: ${name}`),
            isError: true,
          };
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        return {
          content: textContent(`Validation error: ${validationMessage(error)}`),
          isError: true,
        };
      }

      const message = error instanceof Error ? error.message : String(error);
      consola.error(message);
      return {
        content: textContent(`Error: ${message}`),
        isError: true,
      };
    }
  });

  return server;
}

export async function startMcpServer(brain: ZenBrain): Promise<void> {
  const server = createMcpServer(brain);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  consola.success("Zenbrain MCP server running on stdio");
}
