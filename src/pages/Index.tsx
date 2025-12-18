import { useState, useEffect, useCallback } from "react";
import { BarChart3, Filter, Search, Calendar as CalendarIcon } from "lucide-react";
import { CircularProgress } from "@/components/CircularProgress";
import { FlightTable } from "@/components/FlightTable";
import { EventsTable } from "@/components/EventsTable";
import { NotificationCenter } from "@/components/NotificationCenter";
import { OpsAdvisorChat } from "@/components/OpsAdvisorChat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format } from "date-fns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

const Index = () => {
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [opsAdvisorOpen, setOpsAdvisorOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date('2025-10-05')); // Default to date with data
  const [viewType, setViewType] = useState<'flights' | 'events'>('flights');
  const [notificationCount, setNotificationCount] = useState(0);
  const [flightCount, setFlightCount] = useState(0);
  const [eventCount, setEventCount] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);
  const [departureCountryFilter, setDepartureCountryFilter] = useState<string>('all');
  const [arrivalCountryFilter, setArrivalCountryFilter] = useState<string>('all');
  const [availableDepartureCountries, setAvailableDepartureCountries] = useState<string[]>([]);
  const [availableArrivalCountries, setAvailableArrivalCountries] = useState<string[]>([]);
  const [overviewStats, setOverviewStats] = useState<{
    disruptedFlightsPercent: number | null;
    delayedFlightsPercent: number | null;
    passengersImpactedPercent: number | null;
    paxToBeRecovered: number | null;
    paxRecovered: number | null;
  }>({
    disruptedFlightsPercent: null,
    delayedFlightsPercent: null,
    passengersImpactedPercent: null,
    paxToBeRecovered: null,
    paxRecovered: null
  });
  
  // Stable callback for country changes
  const handleCountriesChange = useCallback((departureCountries: string[], arrivalCountries: string[]) => {
    setAvailableDepartureCountries(departureCountries);
    setAvailableArrivalCountries(arrivalCountries);
  }, []);
  
  const currentDate = new Date();
  const dateString = currentDate.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const timeString = currentDate.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  // Fetch notification count and overview stats
  useEffect(() => {
    const targetDate = format(selectedDate, 'yyyy-MM-dd');
    
    // Fetch notification count
    fetch(`/api/events?date=${targetDate}`)
      .then(res => res.json())
      .then(data => {
        setNotificationCount(data.length);
      })
      .catch(err => {
        console.error('Error fetching notification count:', err);
      });
    
    // Fetch overview statistics (uses cached impact data if available)
    fetch(`/api/overview-stats?date=${targetDate}`)
      .then(res => res.json())
      .then(data => {
        console.log('Overview stats:', data);
        setOverviewStats({
          disruptedFlightsPercent: data.disruptedFlightsPercent ?? null,
          delayedFlightsPercent: data.delayedFlightsPercent ?? null,
          passengersImpactedPercent: data.passengersImpactedPercent ?? null,
          paxToBeRecovered: data.paxToBeRecovered ?? null,
          paxRecovered: data.paxRecovered ?? null
        });
      })
      .catch(err => {
        console.error('Error fetching overview stats:', err);
        // Keep null values on error to show "--"
      });
  }, [selectedDate]);

  // Reset counts when switching view types
  useEffect(() => {
    setCurrentPage(1);
  }, [viewType, selectedDate, departureCountryFilter, arrivalCountryFilter]);

  // Reset filters when date changes
  useEffect(() => {
    setDepartureCountryFilter('all');
    setArrivalCountryFilter('all');
  }, [selectedDate]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card px-8 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
              <BarChart3 className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Overview</h1>
              <p className="text-sm text-muted-foreground">Analytics and disruption overview</p>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <Button 
              variant="default" 
              className="gap-2 bg-blue-600 hover:bg-blue-700"
              onClick={() => setNotificationOpen(true)}
            >
              <Users className="h-4 w-4" />
              Garv Agent
              <Badge variant="destructive" className="ml-1 h-5 w-5 rounded-full p-0 flex items-center justify-center">
                {notificationCount}
              </Badge>
            </Button>
            <Button 
              variant="default" 
              className="gap-2 bg-blue-600 hover:bg-blue-700"
              onClick={() => setOpsAdvisorOpen(true)}
            >
              <Users className="h-4 w-4" />
              Ops Advisor
            </Button>

            <div className="text-right border-l border-border pl-6">
              <p className="text-lg font-bold text-foreground">{timeString}</p>
              <p className="text-xs text-muted-foreground">{dateString}</p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-8 py-6">
        {/* Operations Overview Header */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded bg-primary/10 flex items-center justify-center">
              <BarChart3 className="h-5 w-5 text-primary" />
            </div>
            <h2 className="text-xl font-bold text-foreground">OPERATIONS OVERVIEW</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">DATE</span>
            <Badge variant="secondary" className="font-semibold">
              TODAY
            </Badge>
            <Button variant="outline" size="sm" className="gap-2">
              <Filter className="h-4 w-4" />
              ADD FILTER
            </Button>
            <Button variant="outline" size="sm" className="gap-2">
              <Search className="h-4 w-4" />
              SEARCH
            </Button>
          </div>
        </div>

        {/* Overview Section */}
        <div className="mb-8 rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-primary">OVERVIEW</h3>
          </div>

          <div className="grid grid-cols-5 gap-8 justify-items-center">
            <CircularProgress
              percentage={overviewStats.disruptedFlightsPercent}
              label="of flights"
              sublabel="DISRUPTED FLIGHTS"
              color="destructive"
            />
            <CircularProgress
              percentage={overviewStats.delayedFlightsPercent}
              label="of flights"
              sublabel="DELAYED"
              color="warning"
            />
            <CircularProgress
              percentage={overviewStats.passengersImpactedPercent}
              label="of pax"
              sublabel="PASSENGERS IMPACTED"
              color="destructive"
            />
            <CircularProgress
              percentage={overviewStats.paxToBeRecovered}
              label="pax to be recovered"
              sublabel="PAX TO BE RECOVERED"
              color="warning"
            />
            <CircularProgress
              percentage={overviewStats.paxRecovered}
              label="pax recovered"
              sublabel="PAX RECOVERED"
              color="success"
            />
          </div>
        </div>

        {/* Table Controls */}
        <div className="mb-4 flex items-center gap-3 flex-wrap">
          <Select value={viewType} onValueChange={(value) => setViewType(value as 'flights' | 'events')}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="flights">Flights</SelectItem>
              <SelectItem value="events">Events</SelectItem>
            </SelectContent>
          </Select>
          
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="gap-2">
                <CalendarIcon className="h-4 w-4" />
                {format(selectedDate, "PPP")}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(date) => date && setSelectedDate(date)}
                disabled={(date) => date > new Date('2025-10-07')}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          {viewType === 'flights' && (
            <>
              <Select value={departureCountryFilter} onValueChange={(value) => { setDepartureCountryFilter(value); setCurrentPage(1); }}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Departure Country" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departure Countries</SelectItem>
                  {availableDepartureCountries.map(country => (
                    <SelectItem key={country} value={country}>{country}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={arrivalCountryFilter} onValueChange={(value) => { setArrivalCountryFilter(value); setCurrentPage(1); }}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Arrival Country" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Arrival Countries</SelectItem>
                  {availableArrivalCountries.map(country => (
                    <SelectItem key={country} value={country}>{country}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
          
          <span className="text-sm text-muted-foreground">Show</span>
          <Select value={pageSize.toString()} onValueChange={(value) => { setPageSize(Number(value)); setCurrentPage(1); }}>
            <SelectTrigger className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10</SelectItem>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-sm text-muted-foreground">
            entries · Showing {(() => {
              const total = viewType === 'flights' ? flightCount : eventCount;
              const start = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
              const end = Math.min(currentPage * pageSize, total);
              return total === 0 ? `0 ${viewType}` : `${start} to ${end} of ${total} ${viewType}`;
            })()}
          </span>
        </div>

        {/* Data Table */}
        {viewType === 'flights' ? (
          <FlightTable 
            selectedDate={selectedDate} 
            onCountChange={setFlightCount}
            pageSize={pageSize}
            currentPage={currentPage}
            departureCountryFilter={departureCountryFilter}
            arrivalCountryFilter={arrivalCountryFilter}
            onCountriesChange={handleCountriesChange}
          />
        ) : (
          <EventsTable 
            selectedDate={selectedDate} 
            onCountChange={setEventCount}
            pageSize={pageSize}
            currentPage={currentPage}
          />
        )}

        {/* Pagination Controls */}
        {(() => {
          const total = viewType === 'flights' ? flightCount : eventCount;
          const totalPages = Math.ceil(total / pageSize);
          
          if (totalPages <= 1) return null;
          
          return (
            <div className="mt-6 flex items-center justify-center">
              <Pagination>
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious 
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        if (currentPage > 1) setCurrentPage(prev => prev - 1);
                      }}
                      className={currentPage === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                    />
                  </PaginationItem>
                  <PaginationItem>
                    <span className="text-sm text-muted-foreground px-4">
                      Page {currentPage} of {totalPages}
                    </span>
                  </PaginationItem>
                  <PaginationItem>
                    <PaginationNext 
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        if (currentPage < totalPages) setCurrentPage(prev => prev + 1);
                      }}
                      className={currentPage === totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          );
        })()}
      </main>

      {/* Notification Center */}
      <NotificationCenter open={notificationOpen} onOpenChange={setNotificationOpen} selectedDate={selectedDate} />
      
      {/* Ops Advisor Chat */}
      <OpsAdvisorChat open={opsAdvisorOpen} onOpenChange={setOpsAdvisorOpen} />
    </div>
  );
};

export default Index;

function Users(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}
