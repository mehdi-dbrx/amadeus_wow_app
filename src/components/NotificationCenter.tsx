import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { X, AlertTriangle, Sparkles } from "lucide-react";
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

export function NotificationCenter({ open, onOpenChange, selectedDate }: NotificationCenterProps) {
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

        </div>
      </SheetContent>
    </Sheet>
  );
}
