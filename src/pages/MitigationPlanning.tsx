import { useNavigate, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import React from "react";
import { ArrowLeft, AlertTriangle, MapPin, Clock, Users as UsersIcon, Target, CheckCircle2, AlertCircle, TrendingUp, Sparkles, X, Calendar, Plane, Loader2 } from "lucide-react";
import playButtonIcon from "@/assets/images/play-button.png";
import correctGreenCircleIcon from "@/assets/images/correct-green-circle.png";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface AffectedFlight {
  flight_number: string;
  airport: string;
  city: string;
  movement: string;
  passengers: number;
  bags: number;
}

interface SourceDocument {
  document_name: string;
  excerpt: string;
}

interface MitigationStrategy {
  strategy: string;
  recommended: boolean;
  reasoning: string;
  source_documents: SourceDocument[];
}

interface MitigationResponse {
  mitigation_strategies: MitigationStrategy[];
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

interface Event {
  date: string;
  timezone: string;
  expected_duration: string;
  notification_type: string;
  description: string;
  impacted_area: string;
}

const MitigationPlanning = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [editingScenario, setEditingScenario] = useState<string | null>(null);
  const [mitigationData, setMitigationData] = useState<Record<string, MitigationResponse>>({});
  const [loadingMitigation, setLoadingMitigation] = useState<Record<string, boolean>>({});
  const [expandedFlights, setExpandedFlights] = useState<Record<string, boolean>>({});
  const [acceptedStrategies, setAcceptedStrategies] = useState<Record<string, boolean>>({});
  const [executedStrategies, setExecutedStrategies] = useState<Record<string, boolean>>({});
  
  // Get event and impact data from route state
  const routeState = location.state as { event: Event; impact: ImpactData } | null;
  const event = routeState?.event;
  const impact = routeState?.impact;
  
  // Load mitigation strategies from database for all affected flights on mount
  useEffect(() => {
    if (!event || !impact || !impact.affected_flights || impact.affected_flights.length === 0) {
      return;
    }
    
    // Load mitigations for all affected flights
    const loadMitigations = async () => {
      for (const flight of impact.affected_flights) {
        try {
          const requestBody = {
            impacted_area: impact.summary.impacted_area,
            expected_duration: impact.summary.expected_duration,
            notification_type: impact.summary.notification_type,
            date: impact.summary.date,
            timezone: impact.summary.timezone,
            event_description: event.description,
            flight_number: flight.flight_number,
            airport: flight.airport,
            city: flight.city,
            movement: flight.movement,
            passengers: flight.passengers,
            bags: flight.bags
          };
          
          console.log(`Loading mitigation for flight ${flight.flight_number}:`, requestBody);
          
          const response = await fetch('/api/mitigate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody)
          });
          
          if (response.ok) {
            const mitigation = await response.json();
            console.log(`Mitigation response for flight ${flight.flight_number}:`, mitigation);
            setMitigationData(prev => ({ ...prev, [flight.flight_number]: mitigation }));
            // Don't auto-expand - keep mitigations collapsed by default
            if (mitigation.mitigation_strategies && mitigation.mitigation_strategies.length > 0) {
              // Check for already accepted and executed strategies
              mitigation.mitigation_strategies.forEach((s: MitigationStrategy & { status?: string }) => {
                const key = `${flight.flight_number}-${s.strategy}`;
                if (s.status === 'ACCEPTED') {
                  setAcceptedStrategies(prev => ({ ...prev, [key]: true }));
                }
                if (s.status === 'EXECUTED') {
                  setAcceptedStrategies(prev => ({ ...prev, [key]: true }));
                  setExecutedStrategies(prev => ({ ...prev, [key]: true }));
                }
              });
            }
          } else {
            const errorText = await response.text();
            console.error(`Failed to load mitigation for flight ${flight.flight_number}:`, response.status, errorText);
          }
        } catch (error) {
          console.error(`Error loading mitigation for flight ${flight.flight_number}:`, error);
        }
      }
    };
    
    loadMitigations();
  }, [event, impact]);

  const handleGetMitigation = async (flight: AffectedFlight) => {
    if (!event || !impact) return;
    
    setLoadingMitigation(prev => ({ ...prev, [flight.flight_number]: true }));
    
    try {
      const response = await fetch('/api/mitigate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          impacted_area: impact.summary.impacted_area,
          expected_duration: impact.summary.expected_duration,
          notification_type: impact.summary.notification_type,
          date: impact.summary.date,
          timezone: impact.summary.timezone,
          event_description: event.description,
          flight_number: flight.flight_number,
          airport: flight.airport,
          city: flight.city,
          movement: flight.movement,
          passengers: flight.passengers,
          bags: flight.bags
        })
      });
      
      if (response.ok) {
        const mitigation = await response.json();
        console.log('Mitigation response:', mitigation);
        setMitigationData(prev => ({ ...prev, [flight.flight_number]: mitigation }));
        // Keep mitigations collapsed by default - don't auto-expand
      } else {
        console.error('Failed to get mitigation recommendations');
      }
    } catch (error) {
      console.error('Error getting mitigation:', error);
    } finally {
      setLoadingMitigation(prev => ({ ...prev, [flight.flight_number]: false }));
    }
  };

  const handleAcceptScenario = async (flight: AffectedFlight, strategy: MitigationStrategy) => {
    if (!event || !impact) return;
    
    const strategyKey = `${flight.flight_number}-${strategy.strategy}`;
    
    try {
      const response = await fetch('/api/accept-mitigation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          date: impact.summary.date,
          flight_number: flight.flight_number,
          strategy: strategy.strategy,
          accepted_by: 'OPERATOR'
        })
      });
      
      if (response.ok) {
        setAcceptedStrategies(prev => ({ ...prev, [strategyKey]: true }));
        // Reload mitigation data to get updated status from database
        const mitigationResponse = await fetch('/api/mitigate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            impacted_area: impact.summary.impacted_area,
            expected_duration: impact.summary.expected_duration,
            notification_type: impact.summary.notification_type,
            date: impact.summary.date,
            timezone: impact.summary.timezone,
            event_description: event.description,
            flight_number: flight.flight_number,
            airport: flight.airport,
            city: flight.city,
            movement: flight.movement,
            passengers: flight.passengers,
            bags: flight.bags
          })
        });
        
        if (mitigationResponse.ok) {
          const updatedMitigation = await mitigationResponse.json();
          setMitigationData(prev => ({ ...prev, [flight.flight_number]: updatedMitigation }));
          // Update accepted strategies based on status from database
          if (updatedMitigation.mitigation_strategies) {
            updatedMitigation.mitigation_strategies.forEach((s: MitigationStrategy & { status?: string }) => {
              if (s.status === 'ACCEPTED') {
                const key = `${flight.flight_number}-${s.strategy}`;
                setAcceptedStrategies(prev => ({ ...prev, [key]: true }));
              }
            });
          }
        }
      } else {
        console.error('Failed to accept scenario');
      }
    } catch (error) {
      console.error('Error accepting scenario:', error);
    }
  };

  const handlePlayScenario = async (flight: AffectedFlight, strategy: MitigationStrategy) => {
    if (!event || !impact) return;
    
    const strategyKey = `${flight.flight_number}-${strategy.strategy}`;
    
    try {
      // 1. Asynchronously call the agent with mock payload
      const agentPayload = {
        task_type: "execute_mitigation",
        flight_number: flight.flight_number,
        strategy: strategy.strategy,
        event_date: impact.summary.date,
        impacted_area: impact.summary.impacted_area,
        // Mock payload for now
        mock_execution: true
      };
      
      // Call agent asynchronously through backend API (don't wait for response)
      fetch('/api/execute-agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(agentPayload)
      }).catch(err => console.error('Agent call error:', err));
      
      // 2. Update mitigation table with status EXECUTED and executed_by OPERATOR
      const response = await fetch('/api/execute-mitigation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          date: impact.summary.date,
          flight_number: flight.flight_number,
          strategy: strategy.strategy,
          executed_by: 'OPERATOR'
        })
      });
      
      if (response.ok) {
        // 3. Mark as executed and change icon
        setExecutedStrategies(prev => ({ ...prev, [strategyKey]: true }));
        
        // Reload mitigation data to get updated status from database
        const mitigationResponse = await fetch('/api/mitigate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            impacted_area: impact.summary.impacted_area,
            expected_duration: impact.summary.expected_duration,
            notification_type: impact.summary.notification_type,
            date: impact.summary.date,
            timezone: impact.summary.timezone,
            event_description: event.description,
            flight_number: flight.flight_number,
            airport: flight.airport,
            city: flight.city,
            movement: flight.movement,
            passengers: flight.passengers,
            bags: flight.bags
          })
        });
        
        if (mitigationResponse.ok) {
          const updatedMitigation = await mitigationResponse.json();
          setMitigationData(prev => ({ ...prev, [flight.flight_number]: updatedMitigation }));
        }
      } else {
        console.error('Failed to execute scenario');
      }
    } catch (error) {
      console.error('Error executing scenario:', error);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card px-8 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              className="gap-2 text-muted-foreground hover:text-foreground"
              onClick={() => navigate("/")}
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Button>
            <div className="h-6 w-px bg-border" />
            <div>
              <h1 className="text-xl font-bold text-foreground">Mitigation Planning System</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="default" className="gap-2">
              <Sparkles className="h-4 w-4" />
              Garv
            </Button>
            <div className="flex items-center gap-3 border-l border-border pl-4">
              <div className="text-right">
                <p className="text-sm font-semibold text-foreground">Service Recovery Agent</p>
                <p className="text-xs text-muted-foreground">Active Role</p>
              </div>
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                <span className="text-sm font-bold text-primary">SJ</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-8 py-6">
        {/* Notification Banner */}
        {event && (
          <div className="bg-destructive text-destructive-foreground px-6 py-4 mb-6 rounded-lg">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              <p className="font-semibold text-lg">
                {event.description} — {event.impacted_area}
              </p>
            </div>
          </div>
        )}
        
        {/* Tabs */}
        <Tabs defaultValue="impact" className="mb-6">
          <TabsList className="bg-muted/50">
            <TabsTrigger value="impact" className="gap-2">
              <Target className="h-4 w-4" />
              Impact Analysis
            </TabsTrigger>
            <TabsTrigger value="historical" className="gap-2">
              <Clock className="h-4 w-4" />
              Historical Events
            </TabsTrigger>
            <TabsTrigger value="decision" className="gap-2">
              <CheckCircle2 className="h-4 w-4" />
              Decision Summary
            </TabsTrigger>
            <TabsTrigger value="scenarios" className="gap-2">
              <Sparkles className="h-4 w-4" />
              AI Scenarios
            </TabsTrigger>
          </TabsList>

          {/* Edit Actions Dialog */}
          <Dialog open={editingScenario !== null} onOpenChange={() => setEditingScenario(null)}>
            <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <DialogTitle className="text-xl font-bold text-foreground">AI-Powered Scenario Recommendations</DialogTitle>
                    <p className="text-sm text-muted-foreground mt-1">Direct linkage between mitigation scenarios and passenger recovery actions</p>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-6 mt-4">
                {/* Scenario Summary */}
                <Card className="p-6 bg-primary/5 border-primary/20">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <h3 className="font-bold text-lg text-foreground">Smart Re-routing & Mass Rebooking</h3>
                      <Badge variant="destructive" className="font-bold">HIGH PRIORITY</Badge>
                    </div>
                    <div className="text-right text-sm">
                      <p className="text-foreground font-semibold">Confidence: 92%</p>
                      <p className="text-muted-foreground">Timeline: 15-30 minutes to execute</p>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mb-4">
                    Execute proactive rebooking for 1,250+ affected passengers across 8 CDG flights, prioritizing Gold tier and time-sensitive connections.
                  </p>
                  
                  <div>
                    <h4 className="font-semibold text-sm text-foreground mb-3">KEY ACTIONS</h4>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                        <span className="text-muted-foreground">Activate proactive rebooking engine for 1A 102, 1A 104, 1A 192 passengers</span>
                      </div>
                      <div className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                        <span className="text-muted-foreground">Priority rebook 187 Gold tier members to premium alternatives</span>
                      </div>
                      <div className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                        <span className="text-muted-foreground">Deploy self-rebooking capabilities to all affected passengers</span>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Flight AA1205 */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-foreground">Flight AA1205</h3>
                    <div className="flex items-center gap-2">
                      <Badge variant="destructive" className="font-bold">HIGH URGENCY</Badge>
                      <span className="text-sm text-muted-foreground">Urgency window: 45 min</span>
                      <Badge variant="outline">Status: Pending</Badge>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mb-4">JFK — LAX • Impacted passengers: 1 • High priority: 1 • Gold/Silver: 1/0 • Connections: 1</p>

                  <div className="grid grid-cols-3 gap-4 mb-6">
                    {/* Flight Snapshot */}
                    <Card className="p-4">
                      <h4 className="font-semibold text-sm text-foreground mb-3 flex items-center gap-2">
                        <Plane className="h-4 w-4" />
                        FLIGHT SNAPSHOT
                      </h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Flight</span>
                          <span className="text-foreground font-medium">AA1205</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Route</span>
                          <span className="text-foreground font-medium">JFK → LAX</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Departure</span>
                          <span className="text-foreground font-medium">20/01/2024, 14:30:00</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Arrival</span>
                          <span className="text-foreground font-medium">20/01/2024, 18:45:00</span>
                        </div>
                      </div>
                    </Card>

                    {/* Disruption Snapshot */}
                    <Card className="p-4">
                      <h4 className="font-semibold text-sm text-foreground mb-3 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" />
                        DISRUPTION SNAPSHOT
                      </h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Category</span>
                          <span className="text-foreground font-medium">Maintenance</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Issue</span>
                          <p className="text-foreground font-medium mt-1">Aircraft maintenance delay - engine inspection required</p>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Impact Level</span>
                          <span className="text-foreground font-medium">High</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Affected Duration</span>
                          <span className="text-destructive font-medium">45 min</span>
                        </div>
                      </div>
                    </Card>

                    {/* Passenger Impact */}
                    <Card className="p-4">
                      <h4 className="font-semibold text-sm text-foreground mb-3 flex items-center gap-2">
                        <UsersIcon className="h-4 w-4" />
                        PASSENGER IMPACT
                      </h4>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Impacted Passengers</span>
                          <span className="text-foreground font-medium">1</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">High Priority</span>
                          <span className="text-foreground font-medium">1</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Medium / Low</span>
                          <span className="text-foreground font-medium">0</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Gold / Silver</span>
                          <span className="text-foreground font-medium">1 / 0</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Connections Assisted</span>
                          <span className="text-foreground font-medium">1</span>
                        </div>
                      </div>
                    </Card>
                  </div>

                  {/* Priority Rebooking */}
                  <Card className="p-4 mb-4 border-l-4 border-l-primary">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-primary" />
                        <h4 className="font-semibold text-foreground">Priority Rebooking</h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge className="bg-primary/10 text-primary border-primary/20">92% Confidence</Badge>
                        <Badge className="bg-success/10 text-success border-success/20">Top Pick</Badge>
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground mb-4">Rebook passenger on next available flight with same route</p>
                    <div className="grid grid-cols-5 gap-4 text-center">
                      <div>
                        <div className="text-2xl font-bold text-foreground mb-1">85%</div>
                        <div className="text-xs text-muted-foreground">Satisfaction</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-primary mb-1">$150</div>
                        <div className="text-xs text-muted-foreground">Cost</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-foreground mb-1">3/5</div>
                        <div className="text-xs text-muted-foreground">Complexity</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-foreground mb-1">5-10 minutes</div>
                        <div className="text-xs text-muted-foreground">Time</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-success mb-1">95%</div>
                        <div className="text-xs text-muted-foreground">Success</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mt-4">
                      <Button variant="ghost" size="sm" className="text-primary">View Reasoning</Button>
                      <Button variant="ghost" size="sm" className="text-primary">Edit Recommendation</Button>
                    </div>
                  </Card>

                  {/* Premium Compensation Package */}
                  <Card className="p-4 border-l-4 border-l-primary/60">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Target className="h-4 w-4 text-primary" />
                        <h4 className="font-semibold text-foreground">Premium Compensation Package</h4>
                      </div>
                      <Badge className="bg-primary/10 text-primary border-primary/20">88% Confidence</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground mb-4">Offer comprehensive compensation for maintenance disruption</p>
                    <div className="grid grid-cols-5 gap-4 text-center">
                      <div>
                        <div className="text-2xl font-bold text-foreground mb-1">90%</div>
                        <div className="text-xs text-muted-foreground">Satisfaction</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-primary mb-1">$400</div>
                        <div className="text-xs text-muted-foreground">Cost</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-foreground mb-1">2/5</div>
                        <div className="text-xs text-muted-foreground">Complexity</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-foreground mb-1">2-3 minutes</div>
                        <div className="text-xs text-muted-foreground">Time</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-success mb-1">98%</div>
                        <div className="text-xs text-muted-foreground">Success</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mt-4">
                      <Button variant="ghost" size="sm" className="text-primary">View Reasoning</Button>
                      <Button variant="ghost" size="sm" className="text-primary">Edit Recommendation</Button>
                    </div>
                  </Card>
                </div>

                {/* Flight AA892 */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-foreground">Flight AA892</h3>
                    <div className="flex items-center gap-2">
                      <Badge variant="destructive" className="font-bold">HIGH URGENCY</Badge>
                      <span className="text-sm text-muted-foreground">Urgency window: 2h 15min</span>
                      <Badge variant="outline">Status: In Progress</Badge>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mb-4">DFW — ORD • Impacted passengers: 1 • High priority: 1 • Gold/Silver: 0/1 • Connections: 0</p>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <TabsContent value="impact" className="mt-6">
            {/* Header */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-foreground">Impact Analysis</h2>
              <p className="text-sm text-muted-foreground mt-1">Detailed breakdown of affected flights and operational impact</p>
            </div>
            
            {/* Affected Flights Table */}
            {impact?.affected_flights && impact.affected_flights.length > 0 && (
              <Card className="p-6 mb-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-lg text-foreground">Affected Flights</h3>
                  <Badge variant="secondary">
                    {impact.impact.flights_at_risk} flights affected
                  </Badge>
                </div>
                <div className="rounded-lg border border-border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="font-semibold">Flight Number</TableHead>
                        <TableHead className="font-semibold">Airport</TableHead>
                        <TableHead className="font-semibold">City</TableHead>
                        <TableHead className="font-semibold">Movement</TableHead>
                        <TableHead className="font-semibold">Passengers</TableHead>
                        <TableHead className="font-semibold">Bags</TableHead>
                        <TableHead className="font-semibold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {impact.affected_flights.map((flight, idx) => {
                        const mitigation = mitigationData[flight.flight_number];
                        const isExpanded = expandedFlights[flight.flight_number];
                        const hasMitigation = mitigation && mitigation.mitigation_strategies;
                        
                        return (
                          <React.Fragment key={flight.flight_number}>
                            <TableRow className="hover:bg-muted/30">
                              <TableCell className="font-medium text-primary">{flight.flight_number}</TableCell>
                              <TableCell>{flight.airport}</TableCell>
                              <TableCell>{flight.city}</TableCell>
                              <TableCell>
                                <Badge variant={flight.movement === 'Departure' ? 'default' : 'secondary'}>
                                  {flight.movement}
                                </Badge>
                              </TableCell>
                              <TableCell>{flight.passengers.toLocaleString()}</TableCell>
                              <TableCell>{flight.bags.toLocaleString()}</TableCell>
                              <TableCell>
                                <Button
                                  size="sm"
                                  className="bg-warning hover:bg-warning/90 text-white border-warning"
                                  onClick={() => handleGetMitigation(flight)}
                                  disabled={loadingMitigation[flight.flight_number]}
                                >
                                  {loadingMitigation[flight.flight_number] ? (
                                    <>
                                      <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                                      Analyzing...
                                    </>
                                  ) : (
                                    'Get Mitigation Recommendation'
                                  )}
                                </Button>
                              </TableCell>
                            </TableRow>
                            {/* Mitigation Strategies Row */}
                            {hasMitigation && (
                              <TableRow>
                                <TableCell colSpan={7} className="p-0">
                                  <div className="p-6 bg-muted/30">
                                    <div className="flex items-center justify-between mb-4">
                                      <h4 className="font-semibold text-lg text-foreground">
                                        Mitigation Strategies for {flight.flight_number}
                                      </h4>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setExpandedFlights(prev => ({ ...prev, [flight.flight_number]: !isExpanded }))}
                                      >
                                        {isExpanded ? 'Collapse' : 'Expand'}
                                      </Button>
                                    </div>
                                    
                                    {isExpanded && (
                                      <div className="space-y-4">
                                        {/* Recommended Strategies */}
                                        {mitigation.mitigation_strategies
                                          .filter(s => s.recommended)
                                          .map((strategy, sIdx) => (
                                            <Card key={sIdx} className="p-6 border-l-4 border-l-destructive">
                                              <div className="flex items-start justify-between mb-4">
                                                <div className="flex items-center gap-3">
                                                  <Badge variant="destructive" className="font-bold">HIGH</Badge>
                                                  <h3 className="font-bold text-lg text-foreground">{strategy.strategy}</h3>
                                                </div>
                                              </div>

                                              <p className="text-sm text-muted-foreground mb-6">
                                                {strategy.reasoning}
                                              </p>

                                              {/* Source Documents Section */}
                                              {strategy.source_documents && strategy.source_documents.length > 0 && (
                                                <div className="grid grid-cols-3 gap-6 mb-6">
                                                  {/* Key Actions - Show first source document excerpt */}
                                                  <div>
                                                    <h4 className="font-semibold text-sm text-foreground mb-3">Key Actions</h4>
                                                    <div className="space-y-2">
                                                      {strategy.source_documents.slice(0, 3).map((doc, dIdx) => (
                                                        <div key={dIdx} className="flex items-start gap-2 text-sm">
                                                          <CheckCircle2 className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                                                          <span className="text-muted-foreground">{doc.excerpt}</span>
                                                        </div>
                                                      ))}
                                                    </div>
                                                  </div>

                                                  {/* Key Risks - Show regulatory considerations */}
                                                  <div>
                                                    <h4 className="font-semibold text-sm text-foreground mb-3">Regulatory Considerations</h4>
                                                    <div className="space-y-2">
                                                      {strategy.source_documents.map((doc, dIdx) => (
                                                        <div key={dIdx} className="flex items-start gap-2 text-sm">
                                                          <AlertCircle className="h-4 w-4 text-warning mt-0.5 flex-shrink-0" />
                                                          <span className="text-muted-foreground">{doc.document_name}</span>
                                                        </div>
                                                      ))}
                                                    </div>
                                                  </div>

                                                  {/* Benefits - Show reasoning highlights */}
                                                  <div>
                                                    <h4 className="font-semibold text-sm text-foreground mb-3">Benefits</h4>
                                                    <div className="space-y-2">
                                                      <div className="flex items-start gap-2 text-sm">
                                                        <TrendingUp className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                                                        <span className="text-muted-foreground">Compliance with industry standards and regulations</span>
                                                      </div>
                                                      <div className="flex items-start gap-2 text-sm">
                                                        <TrendingUp className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                                                        <span className="text-muted-foreground">Proactive passenger protection measures</span>
                                                      </div>
                                                      <div className="flex items-start gap-2 text-sm">
                                                        <TrendingUp className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                                                        <span className="text-muted-foreground">Reduced operational and legal risks</span>
                                                      </div>
                                                    </div>
                                                  </div>
                                                </div>
                                              )}

                                              <div className="flex items-center justify-between pt-4 border-t border-border">
                                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                  <Target className="h-4 w-4" />
                                                  <span>AI Confidence Score: <span className="font-bold text-foreground">85%</span></span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                  <Button variant="outline" size="sm">View Details</Button>
                                                  <Button 
                                                    variant="outline" 
                                                    size="sm" 
                                                    className="text-primary border-primary/30"
                                                    onClick={() => setEditingScenario(`${flight.flight_number}-${strategy.strategy}`)}
                                                  >
                                                    Edit Actions
                                                  </Button>
                                                  <Button 
                                                    size="sm" 
                                                    className={acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`] 
                                                      ? "bg-[#7CB342] hover:bg-[#7CB342] text-white cursor-not-allowed" 
                                                      : "bg-primary hover:bg-primary/90"}
                                                    disabled={acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`]}
                                                    onClick={() => handleAcceptScenario(flight, strategy)}
                                                  >
                                                    {acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`] ? "Accepted" : "Accept Scenario"}
                                                  </Button>
                                                  <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className={executedStrategies[`${flight.flight_number}-${strategy.strategy}`]
                                                      ? "cursor-default"
                                                      : acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`]
                                                      ? "hover:bg-muted cursor-pointer"
                                                      : "opacity-50 cursor-not-allowed"}
                                                    disabled={!acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`] || executedStrategies[`${flight.flight_number}-${strategy.strategy}`]}
                                                    onClick={() => handlePlayScenario(flight, strategy)}
                                                  >
                                                    <img 
                                                      src={executedStrategies[`${flight.flight_number}-${strategy.strategy}`] 
                                                        ? correctGreenCircleIcon
                                                        : playButtonIcon} 
                                                      alt={executedStrategies[`${flight.flight_number}-${strategy.strategy}`] ? "Executed" : "Play"} 
                                                      className="w-8 h-8"
                                                    />
                                                  </Button>
                                                </div>
                                              </div>
                                            </Card>
                                          ))}
                                      </div>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            )}
            
            {/* Event Details and Weather Forecast */}
            <div className="grid grid-cols-2 gap-6 mb-6">
              {/* Event Details */}
              <Card className="p-6 border-warning/30 bg-warning/5">
                <div className="flex items-center gap-2 mb-4">
                  <AlertTriangle className="h-5 w-5 text-warning" />
                  <h3 className="font-bold text-foreground">Detailed Impact Analysis</h3>
                  <Badge variant="secondary" className="ml-auto">Probability: 90%</Badge>
                  <Button variant="ghost" size="sm" className="text-xs">
                    Collapse
                  </Button>
                </div>

                <div className="space-y-3">
                  <h4 className="font-semibold text-sm text-foreground mb-2">Event Details</h4>
                  <div className="flex items-start gap-2 text-sm">
                    <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Location:</span>
                      <span className="text-foreground ml-1">Paris CDG Hub — Terminals 2E & 2F</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <Clock className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Duration:</span>
                      <span className="text-foreground ml-1">Active for the next 9-12 hours</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Impact:</span>
                      <span className="text-foreground ml-1">Severe Thunderstorm System</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <Target className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Probability:</span>
                      <span className="text-foreground ml-1">90% Occurrence Likelihood</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <UsersIcon className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Passengers Affected:</span>
                      <span className="text-foreground ml-1">
                        {impact ? `${impact.impact.passengers_at_risk.toLocaleString()} across ${impact.impact.flights_at_risk} flights` : '1,250+ across 8 CDG flights'}
                      </span>
                    </div>
                  </div>
                </div>
              </Card>

              {/* Weather Forecast */}
              <Card className="p-6">
                <h3 className="font-bold text-foreground mb-4">Weather Forecast</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Severe thunderstorms over the Paris CDG corridor with intense lightning, torrential rain, and 45-55 mph crosswinds. 
                  Ground operations are intermittently suspended with visibility dropping below 1 km. Expect cascading misconnections 
                  and overnight accommodation demand as the storm band persists through the evening wave.
                </p>
              </Card>
            </div>

          </TabsContent>

          <TabsContent value="historical" className="mt-6">
            {/* Header */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-foreground">Historical Events</h2>
              <p className="text-sm text-muted-foreground mt-1">Review past events and their mitigation strategies</p>
            </div>
            <Card className="p-8 text-center">
              <p className="text-muted-foreground">Historical Events view coming soon...</p>
            </Card>
          </TabsContent>

          <TabsContent value="decision" className="mt-6">
            {/* Header */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-foreground">Decision Summary</h2>
              <p className="text-sm text-muted-foreground mt-1">Overview of decisions and actions taken</p>
            </div>
            <Card className="p-8 text-center">
              <p className="text-muted-foreground">Decision Summary view coming soon...</p>
            </Card>
          </TabsContent>

          <TabsContent value="scenarios" className="mt-6">
            {/* Header */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-foreground">AI Scenarios</h2>
              <p className="text-sm text-muted-foreground mt-1">AI-generated mitigation scenarios and recommendations</p>
            </div>
            <Card className="p-8 text-center">
              <p className="text-muted-foreground">AI Scenarios view coming soon...</p>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

export default MitigationPlanning;
