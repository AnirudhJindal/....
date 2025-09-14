import { useRef, useState, useEffect } from "react";
import { Send, Bot, Loader2, AlertCircle, Wrench } from "lucide-react";
import { serverConnector } from "./utils/serverconct";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { convertMCPToolsToOpenAI } from "./utils/convertTools";
import { callOpenAI } from "./utils/callai";
// Infer tools type from listTools()
type ToolsResponse = Awaited<ReturnType<Client["listTools"]>>;

// Define message type for better type safety
interface Message {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

// Standard OpenAI Chat Completions Response Interface
interface OpenAIChatResponse {
  id: string;
  object: "chat.completion";
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: "assistant";
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: {
          name: string;
          arguments: string;
        };
      }>;
    };
    finish_reason: "stop" | "length" | "tool_calls" | "content_filter";
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

function App() {
  // STATE AND REFS

  
  const inputMsgRef = useRef<HTMLInputElement>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [allTools, setAllTools] = useState<ToolsResponse | null>(null);
  const [mcpConnected, setMcpConnected] = useState<boolean>(false);
  const [allOpenAITools, setAllOpenAITools] = useState<any[]>([]);
  const [history, setHistory] = useState<Message[]>([]); // Complete history (tools + responses)
  const [displayHistory, setDisplayHistory] = useState<Message[]>([]); // Clean history for display
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  
  // HELPER FUNCTIONS
  

  // Helper function to extract content from OpenAI chat completions response
  const extractResponseContent = (response: OpenAIChatResponse): string | null => {
    return response?.choices?.[0]?.message?.content || null;
  };

  // Helper function to extract tool calls from OpenAI chat completions response
  const extractToolCalls = (response: OpenAIChatResponse) => {
    return response?.choices?.[0]?.message?.tool_calls || null;
  };

  
  // MCP CONNECTION LOGIC


  const mcpClient = async () => {
    try {
      setError(""); // Clear any previous errors
      console.log("Connecting to MCP server...");
      
      const connectedClient = await serverConnector();
      const tools = await connectedClient?.listTools();

      if (connectedClient) {
        setClient(connectedClient);
        setMcpConnected(true);
        console.log("MCP Client connected successfully");
      } else {
        setMcpConnected(false);
        setError("Failed to connect MCP client");
        console.error("MCP Client connection failed - no client returned");
        return;
      }

      if (tools) {
        setAllTools(tools);
        console.log("Available tools loaded:", tools.tools.length, "tools");
        console.log("Tools:", tools.tools.map(t => t.name).join(", "));
      } else {
        setAllTools(null);
        console.log("No tools available from MCP server");
      }
    } catch (error) {
      console.error("MCP client connection failed:", error);
      setMcpConnected(false);
      setError(`MCP connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  
  // EFFECT HOOKS
  

  // Auto-connect on mount
  useEffect(() => {
    console.log("App mounted - attempting MCP connection");
    mcpClient();
  }, []);

  // Convert tools when allTools changes
  useEffect(() => {
    if (allTools?.tools && allTools.tools.length > 0) {
      try {
        console.log("Converting MCP tools to OpenAI format...");
        const convertedTools = convertMCPToolsToOpenAI(allTools.tools);
        setAllOpenAITools(convertedTools);
        console.log("Tools converted successfully:", convertedTools.length, "tools");
        console.log("Converted tools:", convertedTools.map((t: any) => t.function.name).join(", "));
      } catch (error) {
        console.error("Tool conversion failed:", error);
        setError(`Tool conversion failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    } else {
      setAllOpenAITools([]);
      console.log("No tools to convert");
    }
  }, [allTools]);

  
  // RESPONSE GENERATION
  

  // Generate conversational response from complete history
 const generateConversationalResponse = async (completeHistory: Message[]): Promise<string> => {
  console.log("Generating conversational response from complete history...");
  
  try {
  
    const conversationalPrompt: Message[] = [
      {
        role: 'system',
        content: `You are a helpful AI assistant. Based on the conversation history and any tool results that were executed, provide a natural, conversational response to the user. 

Key instructions:
- Be conversational and natural, like ChatGPT
- Synthesize information from tool results naturally 
- Don't mention tool names or technical details unless relevant
- Focus on answering the user's question helpfully
- If multiple tools were used, weave the results together naturally
- Sound human and engaging, not robotic`
      },
      ...completeHistory
    ];

    
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer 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`
      },
      body: JSON.stringify({
        model: 'gpt-4.1-nano-2025-04-14', 
        messages: conversationalPrompt,
        temperature: 0.7,
        
      })
    });

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json() as OpenAIChatResponse;
    const content = data?.choices?.[0]?.message?.content;
    
    console.log("Conversational response generated:", content);
    
    return content || "I apologize, but I couldn't generate a proper response.";
    
  } catch (error) {
    console.error("Failed to generate conversational response:", error);
    return "I encountered an error while processing your request. Please try again.";
  }
};

  
  // TOOL EXECUTION LOGIC
  

  const executeUntilComplete = async (conversationHistory: Message[]): Promise<Message[]> => {
    console.log("executeUntilComplete called, history length:", conversationHistory.length);
    
    try {
      // Log the conversation history before making the request
      console.log("Current conversation history:");
      console.log(JSON.stringify(conversationHistory, null, 2));

      // Call OpenAI with current conversation
      console.log("Calling OpenAI API with the following data...");
      const requestPayload = {
        messages: conversationHistory,
        tools: allOpenAITools,
      };
      console.log("OpenAI Request Payload:", JSON.stringify(requestPayload, null, 2));

      const response = await callOpenAI(conversationHistory, allOpenAITools) as OpenAIChatResponse;

      // Log the response 
      console.log("OpenAI response received:");
      console.log(JSON.stringify(response, null, 2));

      if (!response.choices || response.choices.length === 0) {
        throw new Error("No choices returned from OpenAI");
      }

      const choice = response.choices[0];
      const toolCalls = extractToolCalls(response);

      // Log 
      console.log("Tool Calls found in response:");
      console.log(toolCalls ? JSON.stringify(toolCalls, null, 2) : "No tool calls");

      
      if (toolCalls && toolCalls.length > 0) {
        console.log("Executing tool calls...");

        let updatedHistory = [...conversationHistory];
        
        
        const assistantMessage: Message = {
          role: 'assistant',
          content: choice.message.content || "",
          tool_calls: toolCalls
        };
        updatedHistory.push(assistantMessage);

        // Execute each tool call and log the result
        for (const toolCall of toolCalls) {
          const args = JSON.parse(toolCall.function.arguments);
          console.log(`Executing tool ${toolCall.function.name} with arguments:`);
          console.log(JSON.stringify(args, null, 2));

          const result = await client.callTool({ name: toolCall.function.name, arguments: args });

          console.log(`Tool ${toolCall.function.name} executed successfully:`);
          console.log(JSON.stringify(result.content, null, 2));

          // Add tool result to history
          const toolResultMessage: Message = {
            role: 'tool',
            content: JSON.stringify(result.content), 
            tool_call_id: toolCall.id
          };
          updatedHistory.push(toolResultMessage);
        }

        // Log 
        console.log("Updated conversation history after tool calls:");
        console.log(JSON.stringify(updatedHistory, null, 2));

        // Continue recursion
        console.log("Recursing with updated history...");
        return await executeUntilComplete(updatedHistory);
      }

      // If no tool calls exist, add the assistant's response and return
      console.log("No more tool calls. Adding final assistant response...");
      const finalAssistantMessage: Message = {
        role: 'assistant',
        content: choice.message.content || ""
      };
      return [...conversationHistory, finalAssistantMessage];

    } catch (error) {
      console.error("Error during execution:", error);
      const errorMessage: Message = {
        role: 'assistant',
        content: `Error during execution: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
      return [...conversationHistory, errorMessage];
    }
  };


  const handleSendMessage = async () => {
    const userMessage = inputMsgRef.current?.value?.trim();
    
    if (!userMessage) {
      console.warn("Empty message, skipping send");
      return;
    }

    if (!mcpConnected) {
      setError("MCP is not connected. Please connect first.");
      console.error("Attempted to send message without MCP connection");
      return;
    }

    try {
      setIsLoading(true);
      setError("");
      
      // Add user message to starting history
      const newUserMessage: Message = { role: 'user', content: userMessage };
      const startingHistory = [...history, newUserMessage];
      
      console.log("Sending message:", userMessage);
      console.log("Available tools for OpenAI:", allOpenAITools.length);
      console.log("Starting conversation history length:", startingHistory.length);
      
      // Clear input immediately
      if (inputMsgRef.current) {
        inputMsgRef.current.value = '';
      }
      
      // Add user message to display immediately
      setDisplayHistory(prev => [...prev, newUserMessage]);
      
      // Use recursive function to handle all tool calls
      console.log("Starting recursive tool execution...");
      const completeHistory = await executeUntilComplete(startingHistory);
      
      console.log("Tool execution complete, generating conversational response...");
      
      // Generate natural conversational response
      const conversationalResponse = await generateConversationalResponse(completeHistory);
      
      // Create final assistant message for display
      const finalDisplayMessage: Message = {
        role: 'assistant',
        content: conversationalResponse
      };
      
      // Update both histories
      setHistory(completeHistory); // Complete history with all tool calls
      setDisplayHistory(prev => [...prev, finalDisplayMessage]); // Clean display history
      
      console.log("Conversational response added to display");
      
    } catch (error) {
      console.error("Send message failed:", error);
      setError(`Failed to send message: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  
  // UTILITY FUNCTIONS

  const clearError = () => {
    setError("");
  };

  const clearHistory = () => {
    setHistory([]);
    setDisplayHistory([]);
    console.log("Conversation history cleared");
  };
  // RENDER

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      // Header 
      <div className="bg-white shadow-sm border-b p-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <h1 className="text-xl font-bold">MCP Chat Interface</h1>
          <div className="flex items-center space-x-4 text-sm">
            {mcpConnected ? (
              <div className="flex items-center space-x-1 text-green-600">
                <div className="w-2 h-2 rounded-full bg-green-500"></div>
                <span>MCP Connected</span>
              </div>
            ) : (
              <div className="flex items-center space-x-1 text-red-600">
                <div className="w-2 h-2 rounded-full bg-red-500"></div>
                <span>MCP Disconnected</span>
              </div>
            )}
            <div className="flex items-center space-x-1 text-gray-600">
              <Wrench className="w-4 h-4" />
              <span>{allTools ? allTools.tools.length : 0} tools</span>
            </div>
            <div className="text-gray-500 text-xs">
              {displayHistory.length} messages
            </div>
          </div>
          <div className="flex space-x-2">
            <button
              onClick={clearHistory}
              className="px-3 py-1 text-sm bg-gray-500 text-white rounded-lg hover:bg-gray-600 disabled:opacity-50"
              disabled={isLoading || displayHistory.length === 0}
            >
              Clear
            </button>
            <button
              onClick={mcpClient}
              className="px-3 py-1 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              disabled={isLoading}
            >
              {mcpConnected ? "Reconnect" : "Connect"}
            </button>
          </div>
        </div>
      </div>

      // Messages - Using Display History 
      <div className="flex-1 overflow-auto p-4">
        <div className="max-w-4xl mx-auto space-y-4">
          {displayHistory.length === 0 ? (
            <div className="text-center text-gray-500 py-8">
              <Bot className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg mb-2">
                {mcpConnected
                  ? "Ready to chat!"
                  : "Please connect to MCP first"}
              </p>
              <p className="text-sm">
                {mcpConnected
                  ? `I have access to ${allTools ? allTools.tools.length : 0} tools to help you with various tasks.`
                  : "Connect to MCP server to start using AI-powered tools."}
              </p>
              {mcpConnected && allTools && allTools.tools.length > 0 && (
                <div className="mt-4 text-xs text-gray-400">
                  <p>Available tools: {allTools.tools.map(t => t.name).join(", ")}</p>
                </div>
              )}
            </div>
          ) : (
            displayHistory.map((message, index) => (
              <div 
                key={index} 
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div 
                  className={`max-w-3xl p-4 rounded-lg shadow-sm ${
                    message.role === 'user' 
                      ? 'bg-blue-600 text-white' 
                      : 'bg-white text-gray-800 border'
                  }`}
                >
                  <div className="flex items-start space-x-3">
                    {message.role === 'assistant' && <Bot className="w-6 h-6 text-gray-500 mt-1 flex-shrink-0" />}
                    <div className="flex-1">
                      <div className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</div>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-white shadow-sm border p-4 rounded-lg">
                <div className="flex items-center space-x-3">
                  <Bot className="w-6 h-6 text-gray-500" />
                  <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                  <span className="text-gray-600">Thinking...</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Error Display */}
      {error && (
        <div className="p-4 bg-red-50 border-t border-red-200">
          <div className="max-w-4xl mx-auto flex items-center space-x-2 text-red-700">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="flex-1 text-sm">{error}</span>
            <button 
              onClick={clearError}
              className="ml-auto text-red-500 hover:text-red-700 text-xl leading-none font-bold"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Input */}
      <div className="bg-white border-t p-4">
        <div className="max-w-4xl mx-auto">
          <div className="flex space-x-2">
            <input
              ref={inputMsgRef}
              type="text"
              placeholder={mcpConnected ? "Ask me anything..." : "Connect to MCP first..."}
              className="flex-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:bg-gray-100"
              disabled={!mcpConnected || isLoading}
              onKeyPress={handleKeyPress}
            />
            <button
              onClick={handleSendMessage}
              className="bg-blue-600 text-white p-3 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-gray-400"
              disabled={!mcpConnected || isLoading}
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </div>
          {mcpConnected && (
            <div className="mt-2 text-xs text-gray-500 flex justify-between">
              <span>Press Enter to send, Shift+Enter for new line</span>
              <span>{allOpenAITools.length} AI tools available</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;