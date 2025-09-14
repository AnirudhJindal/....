// utils/executeMCPTool.ts
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";

export interface ToolCall {
  id: string;
  type: string;
  function: {
    name: string;
    arguments: string;
  };
}

export interface ToolResult {
  toolCallId: string;
  content: string;
}

export const executeMCPTool = async (toolCall: ToolCall, client: Client): Promise<string> => {
  if (!client) {
    throw new Error("MCP client not connected");
  }

  try {
    const args = JSON.parse(toolCall.function.arguments);
    const result = await client.callTool({
      name: toolCall.function.name,
      arguments: args
    });

    // Extract text content from MCP result
    if (result.content && Array.isArray(result.content)) {
      return result.content
        .filter(item => item.type === 'text')
        .map(item => item.text)
        .join('\n');
    }
    
    return JSON.stringify(result);
  } catch (err) {
    console.error(`Error executing tool ${toolCall.function.name}:`, err);
    throw new Error(`Tool execution failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
  }
};
