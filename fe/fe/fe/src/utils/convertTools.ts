// Convert MCP tools to OpenAI function format
//@ts-ignore
export const convertMCPToolsToOpenAI = (mcpTools: MCPTool[]) => {
  return mcpTools.map(tool => ({
    type: "function" as const,
    function: {
      name: tool.name || "function",
      description: tool.description || `Execute ${tool.name}`,
      parameters: tool.inputSchema || {
        type: "object",
        properties: {},
        required: []
      },
      type: "function" ,
      strict : true


    }
  }));
};