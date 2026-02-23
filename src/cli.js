import * as readline from "readline";
import * as path from "path";
import { AgentCore } from "./agents/agent-core.js";

async function main() {
  const systemPromptPath = path.join(import.meta.dirname, "agents", "SYSTEM.md");
  const agent = await AgentCore.create({ systemPromptPath });

  const printAgentStatus = (a) => {
    console.log(`Model:  ${a.modelId}`);
    console.log(`Tools:  ${a.activeTools.join(", ")}`);
    console.log(`History: ${a.messageCount} messages`);
    console.log();
  };

  printAgentStatus(agent);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  let isRunning = false;
  let isClosing = false;

  const closeApp = (exitCode = 0) => {
    if (isClosing) return;
    isClosing = true;
    agent.dispose();
    rl.close();
    process.exit(exitCode);
  };

  agent.subscribe((event) => {
    switch (event.type) {
      case "message_update":
        if (event.assistantMessageEvent.type === "text_delta") {
          process.stdout.write(event.assistantMessageEvent.delta);
        }
        break;

      case "message_end": {
        const msg = event.message;
        if (msg?.role === "assistant" && msg?.content?.length === 0 && msg?.errorMessage) {
          console.error(`\nAPI Error: ${msg.errorMessage}`);
        }
        break;
      }

      case "tool_execution_start": {
        const args =
          event.args?.path ||
          event.args?.command?.slice(0, 80) ||
          event.args?.query ||
          "";
        console.log(`\n[${event.toolName}] ${args}`);
        break;
      }

      case "agent_end":
        process.stdout.write("\n\n");
        rl.prompt();
        break;
    }
  });

  rl.setPrompt("> ");
  rl.prompt();

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      rl.prompt();
      return;
    }

    if (trimmed === "/help") {
      console.log("Available commands:");
      console.log("  /context  Show token usage and cost");
      console.log("  /prompt   Show full system prompt and tools");
      console.log("  /new      Start a new chat session");
      console.log("  /exit     Exit the app");
      console.log();
      rl.prompt();
      return;
    }

    if (["exit", "quit", "/exit", "/quit"].includes(trimmed)) {
      closeApp(0);
      return;
    }

    if (trimmed === "/context") {
      const ctx = agent.getContextUsage();
      const stats = agent.getSessionStats();
      if (ctx) {
        const used = ctx.tokens != null ? ctx.tokens.toLocaleString() : "unknown";
        const total = ctx.contextWindow.toLocaleString();
        const pct = ctx.percent != null ? `${ctx.percent.toFixed(1)}%` : "unknown";
        console.log(`Context: ${used} / ${total} tokens (${pct})`);
      } else {
        console.log("Context: no usage data yet");
      }
      console.log(`Tokens:  ${stats.tokens.input.toLocaleString()} in / ${stats.tokens.output.toLocaleString()} out`);
      console.log(`Cost:    $${stats.cost.toFixed(4)}`);
      console.log();
      rl.prompt();
      return;
    }

    if (trimmed === "/prompt") {
      console.log(agent.getFullSystemPrompt());
      rl.prompt();
      return;
    }

    if (trimmed === "/new") {
      try {
        await agent.resetSession();
        console.log("Session reset.\n");
        printAgentStatus(agent);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`\nFailed to reset session: ${message}\n`);
      }
      rl.prompt();
      return;
    }

    if (isRunning) {
      console.log("(agent is busy, please wait)");
      return;
    }

    isRunning = true;
    try {
      await agent.sendMessage(trimmed);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`\nError: ${message}\n`);
      rl.prompt();
    } finally {
      isRunning = false;
    }
  });

  process.on("SIGINT", () => {
    process.stdout.write("\n");
    closeApp(0);
  });

  process.on("SIGTERM", () => {
    closeApp(0);
  });

  rl.on("close", () => {
    if (!isClosing) {
      closeApp(0);
    }
  });
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Failed to start agent: ${message}`);
  process.exit(1);
});
