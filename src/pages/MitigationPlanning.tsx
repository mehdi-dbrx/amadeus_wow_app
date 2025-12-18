import { useNavigate, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import React from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, AlertTriangle, MapPin, Clock, Users as UsersIcon, Target, CheckCircle2, AlertCircle, TrendingUp, Sparkles, X, Calendar, Plane, Loader2 } from "lucide-react";
import { OpsAdvisorChat } from "@/components/OpsAdvisorChat";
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
  const [opsAdvisorOpen, setOpsAdvisorOpen] = useState(false);
  const [editingScenario, setEditingScenario] = useState<string | null>(null);
  const [mitigationData, setMitigationData] = useState<Record<string, MitigationResponse>>({});
  const [loadingMitigation, setLoadingMitigation] = useState<Record<string, boolean>>({});
  const [expandedFlights, setExpandedFlights] = useState<Record<string, boolean>>({});
  const [acceptedStrategies, setAcceptedStrategies] = useState<Record<string, boolean>>({});
  const [executedStrategies, setExecutedStrategies] = useState<Record<string, boolean>>({});
  const [acceptingStrategies, setAcceptingStrategies] = useState<Record<string, boolean>>({});
  const [executingStrategies, setExecutingStrategies] = useState<Record<string, boolean>>({});
  const [flightDetails, setFlightDetails] = useState<Record<string, any>>({});
  
  // Get event and impact data from route state
  const routeState = location.state as { event: Event; impact: ImpactData } | null;
  const event = routeState?.event;
  const impact = routeState?.impact;
  
  // Parse editingScenario to get flight number and strategy
  const parsedScenario = editingScenario ? editingScenario.split('-') : null;
  const editingFlightNumber = parsedScenario ? parsedScenario[0] : null;
  const editingStrategyName = parsedScenario && parsedScenario.length > 1 ? parsedScenario.slice(1).join('-') : null;
  
  // Get the flight and strategy data for the editing scenario
  const editingFlight = editingFlightNumber && impact?.affected_flights 
    ? impact.affected_flights.find(f => f.flight_number === editingFlightNumber)
    : null;
  const editingStrategy = editingFlightNumber && editingStrategyName && mitigationData[editingFlightNumber]
    ? mitigationData[editingFlightNumber].mitigation_strategies
        .filter(s => s.recommended)
        .find(s => s.strategy === editingStrategyName)
    : null;
  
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
              // Check for already accepted and executed strategies (only for recommended ones)
              mitigation.mitigation_strategies
                .filter(s => s.recommended)
                .forEach((s: MitigationStrategy & { status?: string }) => {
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
  
  // Fetch detailed flight information when editing scenario
  useEffect(() => {
    if (!editingFlightNumber || !impact?.summary?.date) return;
    
    const fetchFlightDetails = async () => {
      try {
        const response = await fetch(`/api/flights?date=${impact.summary.date}`);
        if (response.ok) {
          const flights = await response.json();
          const flightDetail = flights.find((f: any) => f.flightNo === editingFlightNumber);
          if (flightDetail) {
            setFlightDetails(prev => ({ ...prev, [editingFlightNumber]: flightDetail }));
          }
        }
      } catch (error) {
        console.error('Error fetching flight details:', error);
      }
    };
    
    fetchFlightDetails();
  }, [editingFlightNumber, impact?.summary?.date]);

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
        
        // Check if response indicates agent is still processing
        if (mitigation.error && mitigation.details && mitigation.details.includes('still processing')) {
          console.warn('Agent still processing, will retry...');
          // Retry after a delay
          setTimeout(() => {
            handleGetMitigation(flight);
          }, 3000);
          return;
        }
        
        // Check if we got an error response
        if (mitigation.error && !mitigation.mitigation_strategies) {
          console.error('Failed to get mitigation recommendations:', mitigation.error, mitigation.details);
          alert(`Failed to get mitigation recommendations: ${mitigation.error}\n${mitigation.details || ''}`);
          return;
        }
        
        setMitigationData(prev => ({ ...prev, [flight.flight_number]: mitigation }));
        // Keep mitigations collapsed by default - don't auto-expand
      } else {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
        console.error('Failed to get mitigation recommendations:', response.status, errorData);
        alert(`Failed to get mitigation recommendations: ${errorData.error || 'Unknown error'}`);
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
    const timestamp = new Date().toISOString();
    
    console.log(`[${timestamp}] [ACCEPT] Starting accept scenario`, {
      flight_number: flight.flight_number,
      strategy: strategy.strategy,
      strategyKey,
      currentState: {
        isAccepting: acceptingStrategies[strategyKey],
        isAccepted: acceptedStrategies[strategyKey]
      }
    });
    
    try {
      console.log(`[${timestamp}] [ACCEPT] Calling /api/accept-mitigation`, {
        date: impact.summary.date,
        flight_number: flight.flight_number,
        strategy: strategy.strategy
      });
      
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
          console.log(`[${timestamp}] [ACCEPT] Mitigation data reloaded`, {
            strategiesCount: updatedMitigation.mitigation_strategies?.length || 0
          });
          setMitigationData(prev => ({ ...prev, [flight.flight_number]: updatedMitigation }));
          // Update accepted strategies based on status from database (only for recommended ones)
          if (updatedMitigation.mitigation_strategies) {
            updatedMitigation.mitigation_strategies
              .filter(s => s.recommended)
              .forEach((s: MitigationStrategy & { status?: string }) => {
                if (s.status === 'ACCEPTED') {
                  const key = `${flight.flight_number}-${s.strategy}`;
                  setAcceptedStrategies(prev => ({ ...prev, [key]: true }));
                }
              });
          }
        } else {
          console.warn(`[${timestamp}] [ACCEPT] Failed to reload mitigation data`, {
            status: mitigationResponse.status
          });
        }
        // Clear loading state after all operations complete
        setAcceptingStrategies(prev => ({ ...prev, [strategyKey]: false }));
        console.log(`[${timestamp}] [ACCEPT] Completed successfully`);
      } else {
        const errorData = await response.json().catch(() => ({}));
        console.error(`[${timestamp}] [ACCEPT] Failed to accept scenario`, {
          status: response.status,
          error: errorData
        });
        setAcceptingStrategies(prev => ({ ...prev, [strategyKey]: false }));
      }
    } catch (error) {
      console.error(`[${timestamp}] [ACCEPT] Error accepting scenario:`, error);
      setAcceptingStrategies(prev => ({ ...prev, [strategyKey]: false }));
    }
  };

  const handlePlayScenario = async (flight: AffectedFlight, strategy: MitigationStrategy) => {
    if (!event || !impact) return;
    
    const strategyKey = `${flight.flight_number}-${strategy.strategy}`;
    const timestamp = new Date().toISOString();
    
    console.log(`[${timestamp}] [EXECUTE] Starting execute scenario`, {
      flight_number: flight.flight_number,
      strategy: strategy.strategy,
      strategyKey,
      currentState: {
        isExecuting: executingStrategies[strategyKey],
        isExecuted: executedStrategies[strategyKey],
        isAccepted: acceptedStrategies[strategyKey]
      }
    });
    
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
      
      console.log(`[${timestamp}] [EXECUTE] Calling agent asynchronously`, agentPayload);
      
      // Call agent asynchronously through backend API (don't wait for response)
      fetch('/api/execute-agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(agentPayload)
      }).then(() => {
        console.log(`[${timestamp}] [EXECUTE] Agent call completed`);
      }).catch(err => {
        console.error(`[${timestamp}] [EXECUTE] Agent call error:`, err);
      });
      
      // 2. Update mitigation table with status EXECUTED and executed_by OPERATOR
      console.log(`[${timestamp}] [EXECUTE] Calling /api/execute-mitigation`, {
        date: impact.summary.date,
        flight_number: flight.flight_number,
        strategy: strategy.strategy
      });
      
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
      
      console.log(`[${timestamp}] [EXECUTE] Response received`, {
        status: response.status,
        ok: response.ok
      });
      
      const responseData = await response.json().catch(() => ({}));
      console.log(`[${timestamp}] [EXECUTE] Response data:`, responseData);
      
      if (response.ok) {
        console.log(`[${timestamp}] [EXECUTE] Success - updating state and reloading mitigation data`);
        // 3. Mark as executed and change icon
        setExecutedStrategies(prev => ({ ...prev, [strategyKey]: true }));
        setExecutingStrategies(prev => ({ ...prev, [strategyKey]: false }));
        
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
          console.log(`[${timestamp}] [EXECUTE] Mitigation data reloaded`, {
            strategiesCount: updatedMitigation.mitigation_strategies?.length || 0
          });
          setMitigationData(prev => ({ ...prev, [flight.flight_number]: updatedMitigation }));
        } else {
          console.warn(`[${timestamp}] [EXECUTE] Failed to reload mitigation data`, {
            status: mitigationResponse.status
          });
        }
        console.log(`[${timestamp}] [EXECUTE] Completed successfully`);
      } else {
        console.error(`[${timestamp}] [EXECUTE] Failed to execute scenario`, {
          status: response.status,
          error: responseData
        });
        alert(`Failed to execute scenario: ${responseData.error || 'Unknown error'}`);
        setExecutingStrategies(prev => ({ ...prev, [strategyKey]: false }));
      }
    } catch (error) {
      console.error(`[${timestamp}] [EXECUTE] Error executing scenario:`, error);
      alert(`Error executing scenario: ${error instanceof Error ? error.message : 'Unknown error'}`);
      setExecutingStrategies(prev => ({ ...prev, [strategyKey]: false }));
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
            <Button variant="default" className="gap-2 bg-blue-600 hover:bg-blue-700">
              <Sparkles className="h-4 w-4" />
              Garv Agent
            </Button>
            <Button 
              variant="default" 
              className="gap-2 bg-blue-600 hover:bg-blue-700"
              onClick={() => setOpsAdvisorOpen(true)}
            >
              <UsersIcon className="h-4 w-4" />
              Ops Advisor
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

              {editingFlight && editingStrategy ? (
              <div className="space-y-6 mt-4">
                {/* Scenario Summary */}
                <Card className="p-6 bg-primary/5 border-primary/20">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <h3 className="font-bold text-lg text-foreground">{editingStrategy.strategy}</h3>
                      <Badge variant={editingStrategy.recommended ? "destructive" : "secondary"} className="font-bold">
                        {editingStrategy.recommended ? "HIGH PRIORITY" : "STANDARD"}
                      </Badge>
                    </div>
                    <div className="text-right text-sm">
                      <p className="text-foreground font-semibold">AI Recommended: {editingStrategy.recommended ? "Yes" : "No"}</p>
                      <p className="text-muted-foreground">Timeline: {impact?.summary?.expected_duration || "TBD"}</p>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mb-4">
                    {editingStrategy.reasoning || "No reasoning provided"}
                  </p>
                  
                  {editingStrategy.source_documents && editingStrategy.source_documents.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-sm text-foreground mb-3">KEY ACTIONS</h4>
                    <div className="grid grid-cols-2 gap-3">
                      {editingStrategy.source_documents.slice(0, 6).map((doc, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-sm">
                          <CheckCircle2 className="h-4 w-4 text-success mt-0.5 flex-shrink-0" />
                          <span className="text-muted-foreground">{doc.excerpt || doc.document_name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  )}
                </Card>

                {/* Flight Details */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-foreground">Flight {editingFlight.flight_number}</h3>
                    <div className="flex items-center gap-2">
                      {(() => {
                        // Calculate urgency based on expected duration and impact
                        const duration = impact?.summary?.expected_duration || "";
                        const isHighUrgency = duration && (
                          duration.includes("hour") && parseInt(duration) < 2 ||
                          duration.includes("min") && parseInt(duration) < 60 ||
                          impact?.impact?.flights_at_risk > 10 ||
                          impact?.impact?.passengers_at_risk > 500
                        );
                        return (
                          <Badge variant={isHighUrgency ? "destructive" : "secondary"} className="font-bold">
                            {isHighUrgency ? "HIGH URGENCY" : "STANDARD"}
                          </Badge>
                        );
                      })()}
                      <span className="text-sm text-muted-foreground">
                        Expected Duration: {impact?.summary?.expected_duration || "TBD"}
                      </span>
                      <Badge variant="outline">Status: {flightDetails[editingFlightNumber]?.status || "Unknown"}</Badge>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mb-4">
                    {flightDetails[editingFlightNumber]?.route || `${editingFlight.airport} — ${editingFlight.city}`} • 
                    Impacted passengers: {editingFlight.passengers.toLocaleString()} • 
                    Bags: {editingFlight.bags.toLocaleString()} • 
                    Movement: {editingFlight.movement}
                  </p>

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
                          <span className="text-foreground font-medium">{editingFlight.flight_number}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Route</span>
                          <span className="text-foreground font-medium">
                            {flightDetails[editingFlightNumber]?.route || `${editingFlight.airport} → ${editingFlight.city}`}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Departure</span>
                          <span className="text-foreground font-medium">
                            {(() => {
                              const flightDetail = flightDetails[editingFlightNumber];
                              if (flightDetail?.std) {
                                try {
                                  // Format: DD/MM/YYYY, HH:MM:SS
                                  const dateStr = impact?.summary?.date || new Date().toISOString().split('T')[0];
                                  const [year, month, day] = dateStr.split('-');
                                  // Convert time from "2:30 PM" or "14:30" format to "14:30:00"
                                  let timeStr = flightDetail.std;
                                  if (timeStr.includes('PM') || timeStr.includes('AM')) {
                                    // Convert 12-hour format to 24-hour
                                    const [time, period] = timeStr.split(' ');
                                    const [hours, minutes] = time.split(':');
                                    let hour24 = parseInt(hours);
                                    if (period === 'PM' && hour24 !== 12) hour24 += 12;
                                    if (period === 'AM' && hour24 === 12) hour24 = 0;
                                    timeStr = `${hour24.toString().padStart(2, '0')}:${minutes.padStart(2, '0')}:00`;
                                  } else {
                                    // Already 24-hour format, add seconds if missing
                                    const parts = timeStr.split(':');
                                    if (parts.length === 2) timeStr = `${timeStr}:00`;
                                  }
                                  return `${day}/${month}/${year}, ${timeStr}`;
                                } catch (e) {
                                  return flightDetail.std || 'TBD';
                                }
                              }
                              return 'TBD';
                            })()}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Arrival</span>
                          <span className="text-foreground font-medium">
                            {(() => {
                              const flightDetail = flightDetails[editingFlightNumber];
                              if (flightDetail?.sta) {
                                try {
                                  // Format: DD/MM/YYYY, HH:MM:SS
                                  const dateStr = impact?.summary?.date || new Date().toISOString().split('T')[0];
                                  const [year, month, day] = dateStr.split('-');
                                  // Convert time from "2:30 PM" or "14:30" format to "14:30:00"
                                  let timeStr = flightDetail.sta;
                                  if (timeStr.includes('PM') || timeStr.includes('AM')) {
                                    // Convert 12-hour format to 24-hour
                                    const [time, period] = timeStr.split(' ');
                                    const [hours, minutes] = time.split(':');
                                    let hour24 = parseInt(hours);
                                    if (period === 'PM' && hour24 !== 12) hour24 += 12;
                                    if (period === 'AM' && hour24 === 12) hour24 = 0;
                                    timeStr = `${hour24.toString().padStart(2, '0')}:${minutes.padStart(2, '0')}:00`;
                                  } else {
                                    // Already 24-hour format, add seconds if missing
                                    const parts = timeStr.split(':');
                                    if (parts.length === 2) timeStr = `${timeStr}:00`;
                                  }
                                  return `${day}/${month}/${year}, ${timeStr}`;
                                } catch (e) {
                                  return flightDetail.sta || 'TBD';
                                }
                              }
                              return 'TBD';
                            })()}
                          </span>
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
                          <span className="text-foreground font-medium">{event?.notification_type || "Unknown"}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Issue</span>
                          <p className="text-foreground font-medium mt-1">{event?.description || "No description available"}</p>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Impact Level</span>
                          <span className="text-foreground font-medium">
                            {impact?.impact?.flights_at_risk && impact.impact.flights_at_risk > 10 ? "High" : 
                             impact?.impact?.flights_at_risk && impact.impact.flights_at_risk > 5 ? "Medium" : "Low"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Affected Duration</span>
                          <span className="text-destructive font-medium">{impact?.summary?.expected_duration || "TBD"}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Impacted Area</span>
                          <span className="text-foreground font-medium">{event?.impacted_area || impact?.summary?.impacted_area || "N/A"}</span>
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
                          <span className="text-foreground font-medium">{editingFlight.passengers.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Bags</span>
                          <span className="text-foreground font-medium">{editingFlight.bags.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Movement</span>
                          <span className="text-foreground font-medium">{editingFlight.movement}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Airport</span>
                          <span className="text-foreground font-medium">{editingFlight.airport}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">City</span>
                          <span className="text-foreground font-medium">{editingFlight.city}</span>
                        </div>
                      </div>
                    </Card>
                  </div>

                  {/* Strategy Details */}
                  <Card className="p-4 mb-4 border-l-4 border-l-primary">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Target className="h-4 w-4 text-primary" />
                        <h4 className="font-semibold text-foreground">{editingStrategy.strategy}</h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge className={editingStrategy.recommended ? "bg-primary/10 text-primary border-primary/20" : "bg-secondary/10 text-secondary border-secondary/20"}>
                          {editingStrategy.recommended ? "Recommended" : "Not Recommended"}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground mb-4">{editingStrategy.reasoning}</p>
                    
                    {editingStrategy.source_documents && editingStrategy.source_documents.length > 0 && (
                      <div className="mt-4">
                        <h5 className="font-semibold text-sm text-foreground mb-2">Source Documents</h5>
                        <div className="space-y-2">
                          {editingStrategy.source_documents.map((doc, idx) => (
                            <div key={idx} className="text-sm">
                              <span className="text-muted-foreground font-medium">{doc.document_name}:</span>
                              <span className="text-foreground ml-2">{doc.excerpt}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    
                    <div className="flex items-center gap-2 mt-4 pt-4 border-t border-border">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className={acceptedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] 
                          ? "bg-[#7CB342] hover:bg-[#7CB342] text-white cursor-not-allowed" 
                          : acceptingStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`]
                          ? "bg-primary hover:bg-primary/90 opacity-75"
                          : "bg-primary hover:bg-primary/90"}
                        disabled={acceptedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] || acceptingStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`]}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (editingFlight && editingStrategy) {
                            const key = `${editingFlight.flight_number}-${editingStrategy.strategy}`;
                            // Set state immediately
                            flushSync(() => {
                              setAcceptingStrategies(prev => ({ ...prev, [key]: true }));
                            });
                            // Use requestAnimationFrame to ensure UI updates before async call
                            requestAnimationFrame(() => {
                              handleAcceptScenario(editingFlight, editingStrategy);
                            });
                          }
                        }}
                      >
                        {acceptingStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] ? (
                          <>
                            <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                            Accepting...
                          </>
                        ) : acceptedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] ? (
                          <>
                            <CheckCircle2 className="h-3 w-3 mr-2" />
                            ✓ Accepted
                          </>
                        ) : (
                          "Accept Scenario"
                        )}
                      </Button>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className={executedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`]
                            ? "cursor-default"
                            : acceptedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`]
                            ? executingStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`]
                              ? "hover:bg-muted cursor-pointer opacity-75"
                              : "hover:bg-muted cursor-pointer"
                            : "opacity-50 cursor-not-allowed"}
                          disabled={!acceptedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] || executedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] || executingStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`]}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (editingFlight && editingStrategy) {
                              const key = `${editingFlight.flight_number}-${editingStrategy.strategy}`;
                              // Set state immediately
                              flushSync(() => {
                                setExecutingStrategies(prev => ({ ...prev, [key]: true }));
                              });
                              // Use requestAnimationFrame to ensure UI updates before async call
                              requestAnimationFrame(() => {
                                handlePlayScenario(editingFlight, editingStrategy);
                              });
                            }
                          }}
                        >
                          {executingStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] ? (
                            <Loader2 className="w-8 h-8 animate-spin" />
                          ) : executedStrategies[`${editingFlight.flight_number}-${editingStrategy.strategy}`] ? (
                            <img 
                              src={correctGreenCircleIcon} 
                              alt="Executed" 
                              className="w-8 h-8"
                            />
                          ) : (
                            <img 
                              src={playButtonIcon} 
                              alt="Play" 
                              className="w-8 h-8"
                            />
                          )}
                        </Button>
                        {(() => {
                          const key = `${editingFlight.flight_number}-${editingStrategy.strategy}`;
                          const isAccepting = acceptingStrategies[key];
                          const isExecuting = executingStrategies[key];
                          const shouldShow = isAccepting || isExecuting;
                          return shouldShow ? (
                            <span className="ml-3 text-sm font-medium text-primary">
                              {isAccepting ? '⏳ Accepting...' : '⏳ Executing...'}
                            </span>
                          ) : null;
                        })()}
                      </div>
                    </div>
                  </Card>
                </div>
              </div>
              ) : (
                <div className="p-8 text-center">
                  <p className="text-muted-foreground">Loading scenario details...</p>
                </div>
              )}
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
                                  className={mitigationData[flight.flight_number] 
                                    ? "bg-[#7CB342] hover:bg-[#7CB342] text-white cursor-not-allowed" 
                                    : "bg-warning hover:bg-warning/90 text-white border-warning"}
                                  onClick={() => handleGetMitigation(flight)}
                                  disabled={loadingMitigation[flight.flight_number] || !!mitigationData[flight.flight_number]}
                                >
                                  {loadingMitigation[flight.flight_number] ? (
                                    <>
                                      <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                                      Recommending...
                                    </>
                                  ) : mitigationData[flight.flight_number] ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3 mr-2" />
                                      ✓ Recommended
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
                                        Mitigation Strategies for flight {flight.flight_number} ({mitigation.mitigation_strategies?.filter(s => s.recommended).length || 0})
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
                                                      : acceptingStrategies[`${flight.flight_number}-${strategy.strategy}`]
                                                      ? "bg-primary hover:bg-primary/90 opacity-75"
                                                      : "bg-primary hover:bg-primary/90"}
                                                    disabled={acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`] || acceptingStrategies[`${flight.flight_number}-${strategy.strategy}`]}
                                                    onClick={(e) => {
                                                      e.preventDefault();
                                                      e.stopPropagation();
                                                      const key = `${flight.flight_number}-${strategy.strategy}`;
                                                      console.log('[UI] Accept button clicked, setting accepting state:', key);
                                                      // Set state immediately
                                                      flushSync(() => {
                                                        setAcceptingStrategies(prev => {
                                                          const newState = { ...prev, [key]: true };
                                                          console.log('[UI] Accepting strategies state updated:', newState);
                                                          return newState;
                                                        });
                                                      });
                                                      // Use requestAnimationFrame to ensure UI updates before async call
                                                      requestAnimationFrame(() => {
                                                        handleAcceptScenario(flight, strategy);
                                                      });
                                                    }}
                                                  >
                                                    {acceptingStrategies[`${flight.flight_number}-${strategy.strategy}`] ? (
                                                      <>
                                                        <Loader2 className="h-3 w-3 mr-2 animate-spin" />
                                                        Accepting...
                                                      </>
                                                    ) : acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`] ? (
                                                      <>
                                                        <CheckCircle2 className="h-3 w-3 mr-2" />
                                                        ✓ Accepted
                                                      </>
                                                    ) : (
                                                      "Accept Scenario"
                                                    )}
                                                  </Button>
                                                  <div className="flex items-center gap-2">
                                                    <Button
                                                      size="sm"
                                                      variant="outline"
                                                      className={executedStrategies[`${flight.flight_number}-${strategy.strategy}`]
                                                        ? "cursor-default"
                                                        : acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`]
                                                        ? executingStrategies[`${flight.flight_number}-${strategy.strategy}`]
                                                          ? "hover:bg-muted cursor-pointer opacity-75"
                                                          : "hover:bg-muted cursor-pointer"
                                                        : "opacity-50 cursor-not-allowed"}
                                                      disabled={!acceptedStrategies[`${flight.flight_number}-${strategy.strategy}`] || executedStrategies[`${flight.flight_number}-${strategy.strategy}`] || executingStrategies[`${flight.flight_number}-${strategy.strategy}`]}
                                                      onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        const key = `${flight.flight_number}-${strategy.strategy}`;
                                                        console.log('[UI] Execute button clicked, setting executing state:', key);
                                                        // Set state immediately
                                                        flushSync(() => {
                                                          setExecutingStrategies(prev => {
                                                            const newState = { ...prev, [key]: true };
                                                            console.log('[UI] Executing strategies state updated:', newState);
                                                            return newState;
                                                          });
                                                        });
                                                        // Use requestAnimationFrame to ensure UI updates before async call
                                                        requestAnimationFrame(() => {
                                                          handlePlayScenario(flight, strategy);
                                                        });
                                                      }}
                                                    >
                                                      {executingStrategies[`${flight.flight_number}-${strategy.strategy}`] ? (
                                                        <Loader2 className="w-8 h-8 animate-spin" />
                                                      ) : executedStrategies[`${flight.flight_number}-${strategy.strategy}`] ? (
                                                        <img 
                                                          src={correctGreenCircleIcon} 
                                                          alt="Executed" 
                                                          className="w-8 h-8"
                                                        />
                                                      ) : (
                                                        <img 
                                                          src={playButtonIcon} 
                                                          alt="Play" 
                                                          className="w-8 h-8"
                                                        />
                                                      )}
                                                    </Button>
                                                    {(() => {
                                                      const key = `${flight.flight_number}-${strategy.strategy}`;
                                                      const isAccepting = acceptingStrategies[key];
                                                      const isExecuting = executingStrategies[key];
                                                      const shouldShow = isAccepting || isExecuting;
                                                      return shouldShow ? (
                                                        <span className="ml-3 text-sm font-medium text-primary">
                                                          {isAccepting ? '⏳ Accepting...' : '⏳ Executing...'}
                                                        </span>
                                                      ) : null;
                                                    })()}
                                                  </div>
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
                  {event && (
                    <Badge variant="secondary" className="ml-auto">
                      Probability: {(() => {
                        // Calculate probability based on notification type
                        const probabilities: Record<string, number> = {
                          'weather': 85,
                          'security': 95,
                          'maintenance': 78,
                          'operational': 88
                        };
                        return probabilities[event.notification_type?.toLowerCase() || 'operational'] || 80;
                      })()}%
                    </Badge>
                  )}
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
                      <span className="text-foreground ml-1">
                        {event?.impacted_area || impact?.summary?.impacted_area || 'N/A'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <Clock className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Duration:</span>
                      <span className="text-foreground ml-1">
                        {event?.expected_duration || impact?.summary?.expected_duration || 'TBD'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Impact:</span>
                      <span className="text-foreground ml-1">
                        {event?.notification_type || impact?.summary?.notification_type || 'N/A'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <Target className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Probability:</span>
                      <span className="text-foreground ml-1">
                        {(() => {
                          if (!event) return 'N/A';
                          const probabilities: Record<string, number> = {
                            'weather': 85,
                            'security': 95,
                            'maintenance': 78,
                            'operational': 88
                          };
                          const prob = probabilities[event.notification_type?.toLowerCase() || 'operational'] || 80;
                          return `${prob}% Occurrence Likelihood`;
                        })()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <UsersIcon className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <span className="text-muted-foreground">Passengers Affected:</span>
                      <span className="text-foreground ml-1">
                        {impact ? `${impact.impact.passengers_at_risk.toLocaleString()} across ${impact.impact.flights_at_risk} flights` : 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              </Card>

              {/* Weather Forecast / Event Description */}
              <Card className="p-6">
                <h3 className="font-bold text-foreground mb-4">
                  {event?.notification_type === 'weather' ? 'Weather Forecast' : 'Event Description'}
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {event?.description || impact?.summary?.notification_type || 'No description available.'}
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
      
      {/* Ops Advisor Chat */}
      <OpsAdvisorChat open={opsAdvisorOpen} onOpenChange={setOpsAdvisorOpen} />
    </div>
  );
};

export default MitigationPlanning;
