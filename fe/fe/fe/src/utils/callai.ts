// @ts-ignore
export const callOpenAI = async (messages: Message[], tools: any[]): Promise<any> => {
  // Filter out any messages with null/undefined content
  const cleanMessages = messages.map(msg => {
    const base: any = {
      role: msg.role,
      content: msg.content || ""
    };

    if (msg.tool_calls) {
      base.tool_calls = msg.tool_calls; // keep as array of objects
    }

    if (msg.tool_call_id) {
      base.tool_call_id = msg.tool_call_id; // keep as string
    }

    return base;
  });

  console.log(cleanMessages, "clean messages");

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer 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` // ⚠️ Use env var, not hardcoded key
    },
    body: JSON.stringify({
      model: 'gpt-4.1-nano-2025-04-14',
      messages: cleanMessages,
      tools: tools.length > 0 ? tools : undefined,
      tool_choice: tools.length > 0 ? 'auto' : undefined,
      temperature: 0.7,
    })
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(`OpenAI API error: ${errorData.error?.message || 'Unknown error'}`);
  }

  return response.json();
};
