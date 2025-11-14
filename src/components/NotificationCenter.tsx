import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { X, AlertTriangle, CheckCircle, MessageSquare, Sparkles, Database } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface NotificationCenterProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date;
}

interface Event {
  date: string;
  timezone: string;
  expected_duration: string;
  notification_type: string;
  description: string;
  impacted_area: string;
}

interface AffectedFlight {
  flight_number: string;
  airport: string;
  city: string;
  movement: string;
  passengers: number;
  bags: number;
}

interface ImpactData {
  summary: {
    impacted_area: string;
    expected_duration: string;
    notification_type: string;
    date: string;
    timezone: string;
  };
  impact: {
    flights_at_risk: number;
    passengers_at_risk: number;
    bags_at_risk: number;
  };
  affected_flights?: AffectedFlight[];
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: Date;
}

export function NotificationCenter({ open, onOpenChange, selectedDate }: NotificationCenterProps) {
  const [chatMessage, setChatMessage] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: 'Hello! I am your Garv AI Ops Advisor. I can help you with operational queries, impact analysis, and decision support. How can I assist you today?',
      timestamp: new Date()
    }
  ]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [agentMode, setAgentMode] = useState("assisted");
  const [events, setEvents] = useState<Event[]>([]);
  const [impactData, setImpactData] = useState<Record<number, ImpactData>>({});
  const [loading, setLoading] = useState(false);
  const [analyzingImpact, setAnalyzingImpact] = useState(false);
  const navigate = useNavigate();

  const agentModeLabel = {
    manual: "Manual",
    assisted: "Assisted",
    auto: "Automatic"
  }[agentMode];

  const handleViewMitigationPlan = (eventIdx: number) => {
    const event = events[eventIdx];
    const impact = impactData[eventIdx];
    
    if (!impact) {
      console.warn('Impact data not yet available for this event');
      return;
    }
    
    onOpenChange(false);
    navigate("/mitigation-planning", {
      state: {
        event,
        impact
      }
    });
  };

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
      if (events.length > 0) {
        contextParts.push(`\n## Active Events (${events.length} total)`);
        events.forEach((event, idx) => {
          const impact = impactData[idx];
          contextParts.push(`\n### Event ${idx + 1}: ${event.description}`);
          contextParts.push(`- Type: ${event.notification_type}`);
          contextParts.push(`- Impacted Area: ${event.impacted_area}`);
          contextParts.push(`- Expected Duration: ${event.expected_duration}`);
          contextParts.push(`- Date: ${event.date} (${event.timezone})`);
          if (impact) {
            contextParts.push(`- Impact: ${impact.impact.flights_at_risk} flights, ${impact.impact.passengers_at_risk} passengers, ${impact.impact.bags_at_risk} bags at risk`);
            if (impact.affected_flights && impact.affected_flights.length > 0) {
              const affectedFlightsList = impact.affected_flights.slice(0, 5).map((f: AffectedFlight) =>
                `  - ${f.flight_number} (${f.airport}): ${f.passengers} pax, ${f.bags} bags`
              ).join('\n');
              contextParts.push(`- Affected Flights:\n${affectedFlightsList}`);
              if (impact.affected_flights.length > 5) {
                contextParts.push(`  ... and ${impact.affected_flights.length - 5} more flights`);
              }
            }
          }
        });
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

  // Fetch events when the notification center opens
  useEffect(() => {
    if (open) {
      setLoading(true);
      // Use the selected date from the date picker
      const targetDate = format(selectedDate, 'yyyy-MM-dd');
      fetch(`/api/events?date=${targetDate}`)
        .then(res => res.json())
        .then(data => {
          console.log('NotificationCenter received events:', data);
          setEvents(data);
          setLoading(false);
          
          // Analyze impact for each event
          if (data.length > 0) {
            analyzeEventsImpact(data);
          }
        })
        .catch(err => {
          console.error('Error fetching events for notifications:', err);
          setLoading(false);
        });
    }
  }, [open, selectedDate]);

  // Check for existing impacts and analyze only missing ones
  const analyzeEventsImpact = async (eventsList: Event[]) => {
    setAnalyzingImpact(true);
    
    // First, check which events already have impact data
    for (let i = 0; i < eventsList.length; i++) {
      const event = eventsList[i];
      try {
        const checkResponse = await fetch('/api/check-impact', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            date: event.date,
            timezone: event.timezone,
            expected_duration: event.expected_duration,
            notification_type: event.notification_type,
            impacted_area: event.impacted_area,
            description: event.description
          })
        });
        
        if (checkResponse.ok) {
          const existingImpact = await checkResponse.json();
          console.log(`check-impact response for event ${i}:`, existingImpact);
          if (existingImpact && existingImpact.impact) {
            console.log(`Found existing impact for event ${i}:`, existingImpact.impact);
            setImpactData(prev => ({ ...prev, [i]: existingImpact }));
            continue; // Skip analysis for this event
          }
        }
        
        // No existing impact, analyze it
        console.log(`No existing impact found, analyzing impact for event ${i}:`, event.description);
        const response = await fetch('/api/analyze-impact', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            date: event.date,
            timezone: event.timezone,
            expected_duration: event.expected_duration,
            notification_type: event.notification_type,
            impacted_area: event.impacted_area,
            description: event.description
          })
        });
        
        if (response.ok) {
          const impact = await response.json();
          console.log(`Analyze-impact response for event ${i}:`, impact);
          if (impact && impact.impact) {
            console.log(`Impact data for event ${i}:`, impact.impact);
          setImpactData(prev => ({ ...prev, [i]: impact }));
          } else {
            console.warn(`Impact response missing impact data for event ${i}:`, impact);
          }
        } else {
          const errorText = await response.text();
          console.error(`Failed to analyze impact for event ${i}:`, response.status, errorText);
        }
      } catch (error) {
        console.error(`Error processing impact for event ${i}:`, error);
      }
    }
    
    setAnalyzingImpact(false);
  };

  // Calculate confidence score based on notification type
  const getConfidenceScore = (type: string) => {
    const scores: Record<string, number> = {
      'weather': 85,
      'security': 95,
      'maintenance': 78,
      'operational': 88
    };
    return scores[type] || 80;
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-[500px] p-0 flex flex-col h-full">
        <SheetHeader className="bg-gradient-to-r from-primary to-primary/80 p-6 pb-4 text-primary-foreground">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-white/20 flex items-center justify-center">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <SheetTitle className="text-white text-lg font-bold">
                  GARV Notification Centre
                </SheetTitle>
                <p className="text-xs text-white/80 mt-0.5">Agentic AI Operations Intelligence</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-shrink-0">
              <div className="text-xs font-semibold text-white/70 mb-1">Agent Mode</div>
              <div className="flex items-center gap-2">
                <span className="text-blue-300 text-sm font-semibold">{agentModeLabel}</span>
                <div className="h-2 w-2 rounded-full bg-green-400 animate-pulse" />
              </div>
            </div>
            <Select value={agentMode} onValueChange={setAgentMode}>
              <SelectTrigger className="w-[280px] bg-white/10 border-white/20 text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Manual - Full human control</SelectItem>
                <SelectItem value="assisted">Assisted - AI suggestions with approval</SelectItem>
                <SelectItem value="auto">Automatic - AI decisions</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-white/60 mt-2">
            AI recommends and prepares actions for human approval.
          </p>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto">
          {/* Interactive Notification Centre */}
          <div className="p-4 border-b border-border">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle className="h-4 w-4 text-warning" />
              <h3 className="font-semibold text-sm">Interactive Notification Centre</h3>
              <Badge variant="destructive" className="ml-auto h-5 w-5 rounded-full p-0 flex items-center justify-center text-xs">
                {events.length}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Real-time operational intelligence and risk assessment
            </p>
          </div>

          {/* Alert Cards - Dynamic from Events API */}
          <div className="p-4 space-y-3">
            {loading ? (
              <div className="text-center p-8 text-muted-foreground">
                Loading notifications...
              </div>
            ) : events.length === 0 ? (
              <div className="text-center p-8 text-muted-foreground">
                No active notifications for today
              </div>
            ) : (
              events.map((event, idx) => {
                const confidence = getConfidenceScore(event.notification_type);
                const impact = impactData[idx];
                const isAnalyzing = !impact && analyzingImpact;
                const flightsAtRisk = impact?.impact?.flights_at_risk || 0;
                const hasNoImpact = flightsAtRisk === 0 && !isAnalyzing;
                
                return (
                  <div key={idx} className={`rounded-lg border-2 overflow-hidden ${
                    hasNoImpact 
                      ? 'border-success/30 bg-success/5' 
                      : 'border-warning/30 bg-warning/5'
                  }`}>
                    <div className={`p-3 flex items-center justify-between ${
                      hasNoImpact ? 'bg-success' : 'bg-warning'
                    }`}>
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-white" />
                        <span className="text-sm font-semibold text-white">
                          {event.description}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{confidence}%</span>
                        <Button size="sm" variant="secondary" className="h-7 text-xs px-3">
                          VERIFY
                        </Button>
                      </div>
                    </div>

                    <div className="p-4">
                      <div className="flex items-center gap-2 mb-3">
                        <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm font-semibold">Impact Analysis</span>
                      </div>

                      <div className="space-y-2 mb-3">
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <div className="h-1 w-1 rounded-full bg-muted-foreground" />
                            <span>Impacted Area</span>
                          </div>
                          <span className="font-semibold">{event.impacted_area}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <div className="h-1 w-1 rounded-full bg-muted-foreground" />
                            <span>Expected Duration</span>
                          </div>
                          <span className="font-semibold">{event.expected_duration}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <div className="h-1 w-1 rounded-full bg-muted-foreground" />
                            <span>Flights at Risk</span>
                          </div>
                          <span className="font-semibold">
                            {isAnalyzing ? 'Analyzing...' : impact ? impact.impact.flights_at_risk.toLocaleString() : 'N/A'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <div className="h-1 w-1 rounded-full bg-muted-foreground" />
                            <span>Passengers at Risk</span>
                          </div>
                          <span className="font-semibold">
                            {isAnalyzing ? 'Analyzing...' : impact ? impact.impact.passengers_at_risk.toLocaleString() : 'N/A'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <div className="h-1 w-1 rounded-full bg-muted-foreground" />
                            <span>Bags at Risk</span>
                          </div>
                          <span className="font-semibold">
                            {isAnalyzing ? 'Analyzing...' : impact ? impact.impact.bags_at_risk.toLocaleString() : 'N/A'}
                          </span>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <Button 
                          className="flex-1 bg-primary hover:bg-primary/90"
                          onClick={() => handleViewMitigationPlan(idx)}
                          disabled={!impact || flightsAtRisk === 0}
                        >
                          View Mitigation Plan
                        </Button>
                        <Button variant="outline" className="px-6">
                          Monitor
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Garv Ops Advisor */}
          <div className="p-4 border-t border-border">
            <div className="rounded-lg border-2 border-primary/30 bg-primary/5 overflow-hidden">
              <div className="bg-gradient-to-r from-primary to-primary/80 p-3 flex items-center justify-between">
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

              <div className="p-4">
                <div className="flex items-start gap-2 mb-3">
                  <MessageSquare className="h-4 w-4 text-muted-foreground mt-1" />
                  <span className="text-xs text-muted-foreground">Conversation</span>
                </div>

                {/* Chat Messages */}
                <div className="space-y-3 mb-3 max-h-[300px] overflow-y-auto">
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
                <div className="space-y-2">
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
        </div>
      </SheetContent>
    </Sheet>
  );
}
