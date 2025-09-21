import { useRef, useState, useEffect } from "react";
import { Send, Bot, Loader2, AlertCircle, Wrench, Plus, MessageSquare, Settings, Folder, Layers } from "lucide-react";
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
  
  // Conversation history state
  const [conversations, setConversations] = useState<Array<{
    id: string;
    title: string;
    messages: Message[];
    displayMessages: Message[];
    timestamp: Date;
  }>>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);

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
      
      // If this is the first message in a new conversation, create a new conversation
      if (displayHistory.length === 0 && !currentConversationId) {
        const newConversationId = Date.now().toString();
        const title = generateConversationTitle(userMessage);
        
        const newConversation = {
          id: newConversationId,
          title,
          messages: [],
          displayMessages: [],
          timestamp: new Date()
        };
        
        setConversations(prev => [newConversation, ...prev]);
        setCurrentConversationId(newConversationId);
      }
      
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

  const generateConversationTitle = (firstMessage: string): string => {
    // Generate a title based on the first user message
    const words = firstMessage.trim().split(' ').slice(0, 6).join(' ');
    return words.length > 40 ? words.substring(0, 37) + '...' : words;
  };

  const saveCurrentConversation = () => {
    if (displayHistory.length > 0 && currentConversationId) {
      setConversations(prev => 
        prev.map(conv => 
          conv.id === currentConversationId 
            ? { ...conv, messages: history, displayMessages: displayHistory, timestamp: new Date() }
            : conv
        )
      );
    }
  };

  const startNewConversation = () => {
    // Save current conversation if it exists
    saveCurrentConversation();
    
    // Clear current conversation
    setHistory([]);
    setDisplayHistory([]);
    setCurrentConversationId(null);
    console.log("Started new conversation");
  };

  const loadConversation = (conversationId: string) => {
    // Save current conversation first
    saveCurrentConversation();
    
    const conversation = conversations.find(conv => conv.id === conversationId);
    if (conversation) {
      setHistory(conversation.messages);
      setDisplayHistory(conversation.displayMessages);
      setCurrentConversationId(conversationId);
      console.log("Loaded conversation:", conversation.title);
    }
  };

  const clearHistory = () => {
    startNewConversation();
  };

  // Mock recent chats data - removed since we're using real conversation history now

  // RENDER

  return (
    <div className="flex h-screen bg-[#f8f9fa] text-gray-900">
      {/* Left Sidebar */}
      <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
        {/* Sidebar Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 bg-gradient-to-br from-blue-800 to-black-500 rounded-md flex items-center justify-center">
              <div className="text-white text-sm font-bold">AS</div>
            </div>
            <span className="font-semibold text-gray-800">AutoSheild</span>
          </div>
        </div>

        {/* New Chat Button */}
        <div className="p-4">
          <button 
            onClick={startNewConversation}
            className="w-full flex items-center space-x-2 px-3 py-2 text-sm bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New chat</span>
          </button>
        </div>

        {/* Navigation */}
        <div className="px-4 mb-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer">
              <MessageSquare className="w-4 h-4" />
              <span>Chats</span>
            </div>
          </div>
        </div>

        {/* Recent Conversations */}
        <div className="flex-1 overflow-y-auto px-4">
          <div className="text-xs font-medium text-gray-500 mb-2 uppercase tracking-wider">Recents</div>
          <div className="space-y-1">
            {conversations.map((conversation) => (
              <div 
                key={conversation.id}
                onClick={() => loadConversation(conversation.id)}
                className={`text-sm px-3 py-2 rounded-lg cursor-pointer truncate transition-colors ${
                  currentConversationId === conversation.id 
                    ? 'bg-orange-100 text-blue-800' 
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {conversation.title}
              </div>
            ))}
            {conversations.length === 0 && (
              <div className="text-sm text-gray-400 px-3 py-2">
                No previous conversations
              </div>
            )}
          </div>
        </div>

        {/* User Section */}
        <div className="p-4 border-t border-gray-100">
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 bg-gray-800 text-white rounded-full flex items-center justify-center text-xs font-medium">
              A
            </div>
            <div className="flex-1">
              <div className="text-sm font-medium">aj</div>
              <div className="text-xs text-gray-500"></div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <h1 className="text-lg font-medium text-gray-800">MCP Chat Interface</h1>
              {mcpConnected ? (
                <div className="flex items-center space-x-2 text-sm text-green-600 bg-green-50 px-3 py-1 rounded-full">
                  <div className="w-2 h-2 rounded-full bg-green-500"></div>
                  <span>Connected</span>
                </div>
              ) : (
                <div className="flex items-center space-x-2 text-sm text-red-600 bg-red-50 px-3 py-1 rounded-full">
                  <div className="w-2 h-2 rounded-full bg-red-500"></div>
                  <span>Disconnected</span>
                </div>
              )}
            </div>
            <div className="flex items-center space-x-4 text-sm text-gray-500">
              <div className="flex items-center space-x-2">
                <Wrench className="w-4 h-4" />
                <span>{allTools ? allTools.tools.length : 0} tools</span>
              </div>
              <div className="text-right">
                <div className="text-xs">Auto-Sheild</div>
                <div className="text-xs text-blue-600 hover:underline cursor-pointer"></div>
              </div>
            </div>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-6 py-8">
          <div className="max-w-3xl mx-auto">
            {displayHistory.length === 0 ? (
              <div className="text-center py-20">
                <div className="w-16 h-16 bg-gradient-to-br   rounded-full flex items-center justify-center mx-auto mb-6">
                  <div className="text-white text-2xl">✨</div>
                </div>
                <h2 className="text-2xl font-light text-gray-800 mb-4">aj returns!</h2>
                <p className="text-gray-500 mb-8">
                  {mcpConnected
                    ? `Ready to help with ${allTools ? allTools.tools.length : 0} available tools`
                    : "Connect to MCP to get started"}
                </p>
                {!mcpConnected && (
                  <button
                    onClick={mcpClient}
                    className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
                  >
                    Connect to MCP
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {displayHistory.map((message, index) => (
                  <div key={index} className="flex space-x-4">
                    {message.role === 'assistant' && (
                      <div className="w-8 h-8 bg-gradient-to-br from-blue-400 to-gray-500 rounded-full flex items-center justify-center flex-shrink-0">
                        <div className="text-white text-sm">✨</div>
                      </div>
                    )}
                    {message.role === 'user' && (
                      <div className="w-8 h-8 bg-gray-800 text-white rounded-full flex items-center justify-center text-sm font-medium flex-shrink-0">
                        A
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="prose prose-sm max-w-none">
                        <div className="whitespace-pre-wrap text-gray-800 leading-relaxed">
                          {message.content}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex space-x-4">
                    <div className="w-8 h-8 bg-gradient-to-br from-blue-400 to-red-500 rounded-full flex items-center justify-center flex-shrink-0">
                      <div className="text-white text-sm">✨</div>
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center space-x-2 text-gray-500">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="text-sm">Thinking...</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Error Display */}
        {error && (
          <div className="mx-6 mb-4">
            <div className="max-w-3xl mx-auto bg-red-50 border border-red-200 rounded-lg p-4">
              <div className="flex items-center space-x-2 text-red-700">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span className="flex-1 text-sm">{error}</span>
                <button 
                  onClick={clearError}
                  className="text-red-500 hover:text-red-700 text-lg leading-none font-bold"
                >
                  ×
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Input Area */}
        <div className="px-6 py-4 bg-white border-t border-gray-200">
          <div className="max-w-3xl mx-auto">
            <div className="relative">
              <input
                ref={inputMsgRef}
                type="text"
                placeholder={mcpConnected ? "Reply to Claude..." : "Connect to MCP first..."}
                className="w-full px-4 py-3 pr-12 text-gray-800 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:bg-gray-100"
                disabled={!mcpConnected || isLoading}
                onKeyPress={handleKeyPress}
              />
              <div className="absolute right-2 top-1/2 transform -translate-y-1/2 flex items-center space-x-2">
                <div className="text-xs text-gray-400 mr-2">
                  Auto-sheild
                </div>
                <button
                  onClick={handleSendMessage}
                  className="w-8 h-8 bg-gray-200 hover:bg-gray-300 rounded-lg flex items-center justify-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={!mcpConnected || isLoading}
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-gray-600" />
                  ) : (
                    <Send className="w-4 h-4 text-gray-600" />
                  )}
                </button>
              </div>
            </div>
            {mcpConnected && (
              <div className="mt-2 text-xs text-gray-500 text-center">
                autosheild does not have the ability to run the code it generates yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;