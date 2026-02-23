import "dotenv/config";
import {
  createAgentSession,
  DefaultResourceLoader,
  SessionManager,
} from "@mariozechner/pi-coding-agent";
import { getModels, getProviders, streamSimple } from "@mariozechner/pi-ai";
import { webSearchTool } from "../tools/web-search.js";
import * as path from "path";
import * as fs from "fs";

export class AgentCore {
  constructor(session, modelId) {
    this.session = session;
    this._modelId = modelId;
  }

  static resolveModelFromEnv() {
    const providerValue = process.env.AI_MODEL_PROVIDER?.trim();
    const modelValue = process.env.AI_MODEL_NAME?.trim();

    if (!providerValue) {
      throw new Error("AI_MODEL_PROVIDER is required.");
    }
    if (!modelValue) {
      throw new Error("AI_MODEL_NAME is required.");
    }

    const providers = getProviders();
    if (!providers.includes(providerValue)) {
      throw new Error(
        `Invalid AI_MODEL_PROVIDER="${providerValue}". Valid providers: ${providers.join(", ")}`
      );
    }

    const models = getModels(providerValue);
    const model = models.find((candidate) => candidate.id === modelValue);

    if (!model) {
      throw new Error(
        `Invalid AI_MODEL_NAME="${modelValue}" for provider "${providerValue}". Valid models: ${models
          .map((candidate) => candidate.id)
          .join(", ")}`
      );
    }

    return model;
  }

  static async create(options = {}) {
    const sessionDir = options.sessionDir ?? path.join(process.cwd(), ".sessions");
    await fs.promises.mkdir(sessionDir, { recursive: true });
    const sessionFile = path.join(sessionDir, "assistant.jsonl");

    const model = this.resolveModelFromEnv();
    const sessionManager = SessionManager.open(sessionFile);
    const resourceLoader = await this.createResourceLoader(options.systemPromptPath);

    const { session } = await createAgentSession({
      model,
      thinkingLevel: "off",
      sessionManager,
      resourceLoader,
      customTools: [webSearchTool],
    });

    session.agent.streamFn = streamSimple;
    await session.newSession();

    return new AgentCore(session, model.id);
  }

  static async loadSystemPrompt(systemPromptPath) {
    if (!systemPromptPath) return undefined;

    try {
      return await fs.promises.readFile(systemPromptPath, "utf-8");
    } catch (err) {
      if (err && typeof err === "object" && err.code === "ENOENT") {
        return undefined;
      }
      throw err;
    }
  }

  static async createResourceLoader(systemPromptPath) {
    const systemPrompt = await this.loadSystemPrompt(systemPromptPath);
    const resourceLoaderOptions = {
      agentsFilesOverride: () => ({ agentsFiles: [] }),
    };

    if (systemPrompt) {
      resourceLoaderOptions.systemPromptOverride = () => systemPrompt;
      resourceLoaderOptions.appendSystemPromptOverride = () => [];
    }

    const resourceLoader = new DefaultResourceLoader(resourceLoaderOptions);
    await resourceLoader.reload();
    return resourceLoader;
  }

  subscribe(listener) {
    return this.session.subscribe(listener);
  }

  async sendMessage(text) {
    await this.session.prompt(text);
  }

  async resetSession() {
    await this.session.newSession();
  }

  dispose() {
    this.session.dispose();
  }

  get modelId() {
    return this._modelId;
  }

  get messageCount() {
    return this.session.messages.length;
  }

  get activeTools() {
    return this.session.getActiveToolNames();
  }

  getContextUsage() {
    return this.session.getContextUsage();
  }

  getSessionStats() {
    return this.session.getSessionStats();
  }

  getFullSystemPrompt() {
    const systemPrompt = this.session.systemPrompt;
    const tools = this.session.agent.state.tools;

    let output = "=== SYSTEM PROMPT ===\n\n";
    output += systemPrompt;
    output += "\n\n=== TOOL DEFINITIONS ===\n\n";
    output += `${tools.length} tools registered:\n\n`;

    for (const tool of tools) {
      output += `--- ${tool.name} ---\n`;
      output += `Description: ${tool.description ?? "(none)"}\n`;
      if (tool.parameters) {
        output += `Parameters: ${JSON.stringify(tool.parameters, null, 2)}\n`;
      }
      output += "\n";
    }

    return output;
  }
}
