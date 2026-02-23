import { Type } from "@mariozechner/pi-ai";
import { BraveSearch } from "brave-search";

const webSearchParams = Type.Object({
  query: Type.String({ description: "Search query" }),
});

export const webSearchTool = {
  name: "web_search",
  label: "Web Search",
  description:
    "Search the web for documentation, error messages, or general information",
  parameters: webSearchParams,
  execute: async (_id, params, _signal, _onUpdate, _ctx) => {
    const apiKey = process.env.BRAVE_API_KEY;
    if (!apiKey) {
      return {
        content: [
          {
            type: "text",
            text: "Error: BRAVE_API_KEY is not configured. Set it in your .env file.",
          },
        ],
        details: { query: params.query },
      };
    }

    try {
      const braveSearch = new BraveSearch(apiKey);
      const data = await braveSearch.webSearch(params.query, { count: 5 });
      const results = data.web?.results ?? [];
      const topResults = results.slice(0, 5);

      if (topResults.length === 0) {
        return {
          content: [
            { type: "text", text: `No results found for: "${params.query}"` },
          ],
          details: { query: params.query },
        };
      }

      const formatted = topResults
        .map(
          (result, index) =>
            `${index + 1}. ${result.title}\n   ${result.url}\n   ${result.description ?? ""}`
        )
        .join("\n\n");

      return {
        content: [
          {
            type: "text",
            text: `Search results for "${params.query}":\n\n${formatted}`,
          },
        ],
        details: { query: params.query },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [
          {
            type: "text",
            text: `Web search failed: ${message}`,
          },
        ],
        details: { query: params.query },
      };
    }
  },
};
