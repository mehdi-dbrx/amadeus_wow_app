import { useState } from "react";
import { CheckCircle, MessageSquare, Database } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

interface OpsAdvisorChatProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: Date;
}

export function OpsAdvisorChat({ open, onOpenChange }: OpsAdvisorChatProps) {
  const [chatMessage, setChatMessage] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: 'Hello! I am your Garv AI Ops Advisor. I can help you with operational queries, impact analysis, and decision support. How can I assist you today?',
      timestamp: new Date()
    }
  ]);
  const [isChatLoading, setIsChatLoading] = useState(false);

  const gatherApplicationContext = async (): Promise<string> => {
    try {
      const targetDate = '2025-10-05'; // Use the same date as events
      const contextParts: string[] = [];
      
      // Get flights data
      const flightsResponse = await fetch(`/api/flights?date=${targetDate}`);
      if (flightsResponse.ok) {
        const flights = await flightsResponse.json();
        contextParts.push(`## Current Flight Operations (${targetDate})`);
        contextParts.push(`Total flights: ${flights.length}`);
        if (flights.length > 0) {
          const sampleFlights = flights.slice(0, 10).map((f: any) => 
            `- ${f.flightNo}: ${f.route} | Status: ${f.status} | PAX: ${f.paxImpacted} | STD: ${f.std} ETD: ${f.etd}`
          ).join('\n');
          contextParts.push(`Sample flights:\n${sampleFlights}`);
          if (flights.length > 10) {
            contextParts.push(`... and ${flights.length - 10} more flights`);
          }
        }
      }
      
      // Get events data
      const eventsResponse = await fetch(`/api/events?date=${targetDate}`);
      if (eventsResponse.ok) {
        const events = await eventsResponse.json();
        if (events.length > 0) {
          contextParts.push(`\n## Active Events (${events.length} total)`);
          events.forEach((event: any, idx: number) => {
            contextParts.push(`\n### Event ${idx + 1}: ${event.description}`);
            contextParts.push(`- Type: ${event.notification_type}`);
            contextParts.push(`- Impacted Area: ${event.impacted_area}`);
            contextParts.push(`- Expected Duration: ${event.expected_duration}`);
            contextParts.push(`- Date: ${event.date} (${event.timezone})`);
          });
        }
      }
      
      // Get overview stats
      const statsResponse = await fetch(`/api/overview-stats?date=${targetDate}`);
      if (statsResponse.ok) {
        const stats = await statsResponse.json();
        contextParts.push(`\n## Operational Overview`);
        contextParts.push(`- Total Flights: ${stats.totalFlights || 'N/A'}`);
        contextParts.push(`- Delayed Flights: ${stats.delayedFlights || 'N/A'} (${stats.delayedFlightsPercent || 0}%)`);
        contextParts.push(`- Disrupted Flights: ${stats.totalFlightsAffected || 'N/A'} (${stats.disruptedFlightsPercent || 0}%)`);
        contextParts.push(`- Passengers Impacted: ${stats.totalPassengersAffected || 'N/A'} (${stats.passengersImpactedPercent || 0}%)`);
      }
      
      return contextParts.join('\n');
    } catch (error) {
      console.error('Error gathering application context:', error);
      return 'Unable to gather application context at this time.';
    }
  };

  const handleSendMessage = async (includeContext: boolean = false) => {
    if (isChatLoading) return;
    
    // Allow sending with context even without a message (context-only query)
    if (!includeContext && !chatMessage.trim()) return;

    const currentMessage = chatMessage.trim() || 'Please analyze the current operational situation.';
    const userMessage: ChatMessage = {
      role: 'user',
      content: currentMessage,
      timestamp: new Date()
    };

    // Add user message to chat
    setChatMessages(prev => [...prev, userMessage]);
    setChatMessage('');
    setIsChatLoading(true);

    try {
      // Prepare messages array for the API (include conversation history)
      let messages = [...chatMessages, userMessage].map(msg => ({
        role: msg.role,
        content: msg.content
      }));
      
      // Silently inject application context if requested
      if (includeContext) {
        const context = await gatherApplicationContext();
        // Inject context as part of the user message (silently, not shown in chat)
        messages = [
          ...messages.slice(0, -1), // All messages except the last user message
          {
            role: 'user',
            content: `[Application Context]\n${context}\n\n[User Question]\n${currentMessage}`
          }
        ];
      }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages }),
      });

      if (!response.ok) {
        throw new Error('Failed to get response');
      }

      const data = await response.json();
      const assistantText = data.text || data.choices?.[0]?.message?.content || 'Sorry, I could not generate a response.';

      const assistantMessage: ChatMessage = {
        role: 'assistant',
        content: assistantText,
        timestamp: new Date()
      };

      setChatMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      console.error('Error sending chat message:', error);
      const errorMessage: ChatMessage = {
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.',
        timestamp: new Date()
      };
      setChatMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsChatLoading(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-[500px] p-0 flex flex-col h-full">
        <SheetHeader className="bg-gradient-to-r from-primary to-primary/80 p-6 pb-4 text-primary-foreground">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-white/20 flex items-center justify-center">
                <CheckCircle className="h-5 w-5" />
              </div>
              <div>
                <SheetTitle className="text-white text-lg font-bold">
                  Ops Advisor
                </SheetTitle>
                <p className="text-xs text-white/80 mt-0.5">Garv AI Operations Intelligence</p>
              </div>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-hidden p-4 flex flex-col">
          <div className="rounded-lg border-2 border-primary/30 bg-primary/5 overflow-hidden flex flex-col h-full">
            <div className="bg-gradient-to-r from-primary to-primary/80 p-3 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-white" />
                <span className="text-sm font-semibold text-white">Garv Ops Advisor</span>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" className="h-6 text-xs px-2">
                  History
                </Button>
                <Badge className="bg-success text-success-foreground text-xs px-2">
                  New Chat
                </Badge>
              </div>
            </div>

            <div className="p-4 flex flex-col flex-1 overflow-hidden">
              <div className="flex items-start gap-2 mb-3 flex-shrink-0">
                <MessageSquare className="h-4 w-4 text-muted-foreground mt-1" />
                <span className="text-xs text-muted-foreground">Conversation</span>
              </div>

              {/* Chat Messages */}
              <div className="space-y-3 mb-3 flex-1 overflow-y-auto">
                {chatMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg p-3 text-sm ${
                      msg.role === 'user'
                        ? 'bg-primary/10 ml-8'
                        : 'bg-muted/50 mr-8'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <div className="text-foreground prose prose-sm dark:prose-invert max-w-none">
                        <ReactMarkdown
                          components={{
                            p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                            h1: ({ children }) => <h1 className="text-lg font-bold mb-2">{children}</h1>,
                            h2: ({ children }) => <h2 className="text-base font-bold mb-2">{children}</h2>,
                            h3: ({ children }) => <h3 className="text-sm font-bold mb-1">{children}</h3>,
                            ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
                            ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
                            li: ({ children }) => <li className="ml-2">{children}</li>,
                            code: ({ children, className }) => (
                              <code className="bg-muted px-1 py-0.5 rounded text-xs font-mono">{children}</code>
                            ),
                            pre: ({ children }) => (
                              <pre className="bg-muted p-2 rounded text-xs overflow-x-auto mb-2">{children}</pre>
                            ),
                            strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
                            em: ({ children }) => <em className="italic">{children}</em>,
                            blockquote: ({ children }) => (
                              <blockquote className="border-l-4 border-muted-foreground pl-2 italic mb-2">{children}</blockquote>
                            ),
                          }}
                        >
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      <p className="text-foreground whitespace-pre-wrap">{msg.content}</p>
                    )}
                    {msg.timestamp && (
                      <p className="text-xs text-muted-foreground mt-2">
                        {msg.timestamp.toLocaleTimeString()}
                      </p>
                    )}
                  </div>
                ))}
                {isChatLoading && (
                  <div className="bg-muted/50 rounded-lg p-3 text-sm mr-8">
                    <p className="text-muted-foreground">Thinking...</p>
                  </div>
                )}
              </div>

              {/* Chat Input */}
              <div className="space-y-2 flex-shrink-0">
                <Textarea
                  placeholder="Ask AI for guidance..."
                  value={chatMessage}
                  onChange={(e) => setChatMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !isChatLoading) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  className="min-h-[80px] resize-none"
                  disabled={isChatLoading}
                />
                <div className="flex gap-2">
                  <Button 
                    variant="outline"
                    size="sm"
                    onClick={() => handleSendMessage(true)}
                    disabled={isChatLoading}
                    title="Send with application context (flights, events, impacts)"
                    className="flex items-center gap-1"
                  >
                    <Database className="h-3 w-3" />
                    <span className="hidden sm:inline">With Context</span>
                  </Button>
                  <Button 
                    className="flex-1" 
                    size="sm"
                    onClick={() => handleSendMessage(false)}
                    disabled={!chatMessage.trim() || isChatLoading}
                  >
                    {isChatLoading ? 'Sending...' : 'Send Message'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

