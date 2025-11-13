import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useState, useEffect } from "react";
import { format } from "date-fns";

interface Flight {
  flightNo: string;
  route: string;
  std: string;
  etd: string;
  sta: string;
  eta: string;
  departure_country: string;
  departure_city: string;
  arrival_country: string;
  arrival_city: string;
  status: string;
  paxImpacted: number | string;
  paxRecovered: number | string;
}

interface FlightTableProps {
  selectedDate: Date;
  onCountChange?: (count: number) => void;
  pageSize?: number;
  currentPage?: number;
}

export const FlightTable = ({ selectedDate, onCountChange, pageSize = 50, currentPage = 1 }: FlightTableProps) => {
  const [flights, setFlights] = useState<Flight[]>([]);
  const [loading, setLoading] = useState(true);

  // Helper function to format time with smaller AM/PM
  const formatTimeWithSmallAMPM = (timeStr: string) => {
    if (!timeStr || timeStr === 'N/A') return timeStr;
    // Split time and AM/PM (e.g., "04:35 PM" -> ["04:35", "PM"])
    const parts = timeStr.split(' ');
    if (parts.length === 2) {
      return (
        <>
          {parts[0]}
          <span className="text-[0.65rem] leading-none">{parts[1]}</span>
        </>
      );
    }
    return timeStr;
  };

  useEffect(() => {
    setLoading(true);
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    console.log('FlightTable fetching for date:', dateStr, 'selectedDate:', selectedDate);
    fetch(`/api/flights?date=${dateStr}`)
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        console.log('Received flights:', data.length, 'data type:', Array.isArray(data) ? 'array' : typeof data);
        if (Array.isArray(data)) {
          setFlights(data);
          onCountChange?.(data.length);
        } else {
          console.error('Expected array but got:', data);
          setFlights([]);
          onCountChange?.(0);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching flights:', err);
        setFlights([]);
        onCountChange?.(0);
        setLoading(false);
      });
  }, [selectedDate, onCountChange]);

  if (loading) {
    return <div className="text-center p-8">Loading flights...</div>;
  }

  // Calculate pagination
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedFlights = flights.slice(startIndex, endIndex);

  return (
    <div className="rounded-lg border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead className="font-semibold text-xs">Flight No.</TableHead>
            <TableHead className="font-semibold text-xs w-28">Route</TableHead>
            <TableHead className="font-semibold text-xs w-20">STD</TableHead>
            <TableHead className="font-semibold text-xs w-20">ETD</TableHead>
            <TableHead className="font-semibold text-xs w-20">STA</TableHead>
            <TableHead className="font-semibold text-xs w-20">ETA</TableHead>
            <TableHead className="font-semibold text-xs">Departure Country</TableHead>
            <TableHead className="font-semibold text-xs">Departure City</TableHead>
            <TableHead className="font-semibold text-xs">Arrival Country</TableHead>
            <TableHead className="font-semibold text-xs">Arrival City</TableHead>
            <TableHead className="font-semibold text-xs">Disruption Status</TableHead>
            <TableHead className="font-semibold text-xs">PAX Impacted</TableHead>
            <TableHead className="font-semibold text-xs">PAX recovered</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginatedFlights.map((flight, idx) => (
            <TableRow key={idx} className="hover:bg-muted/30">
              <TableCell className="font-medium text-primary text-xs">{flight.flightNo}</TableCell>
              <TableCell className="text-xs w-28">{flight.route}</TableCell>
              <TableCell className="text-xs w-20">{formatTimeWithSmallAMPM(flight.std)}</TableCell>
              <TableCell
                className={`text-xs w-20 ${
                  flight.etd !== flight.std ? "text-destructive font-medium" : ""
                }`}
              >
                {formatTimeWithSmallAMPM(flight.etd)}
              </TableCell>
              <TableCell className="text-xs w-20">{formatTimeWithSmallAMPM(flight.sta)}</TableCell>
              <TableCell
                className={`text-xs w-20 ${
                  flight.eta !== flight.sta ? "text-destructive font-medium" : ""
                }`}
              >
                {formatTimeWithSmallAMPM(flight.eta)}
              </TableCell>
              <TableCell className="text-xs font-medium" style={{ color: '#1E90FF' }}>{flight.departure_country ? flight.departure_country.toUpperCase() : 'N/A'}</TableCell>
              <TableCell className="text-xs" style={{ color: '#0a335e' }}>{flight.departure_city}</TableCell>
              <TableCell className="text-xs font-medium" style={{ color: '#27AE60' }}>{flight.arrival_country ? flight.arrival_country.toUpperCase() : 'N/A'}</TableCell>
              <TableCell className="text-xs" style={{ color: '#27AE60' }}>{flight.arrival_city}</TableCell>
              <TableCell className="text-xs">
                <Badge variant="secondary" className="bg-muted text-muted-foreground text-xs px-1.5 py-0.5">
                  {flight.status}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground text-xs">{flight.paxImpacted}</TableCell>
              <TableCell className="text-muted-foreground text-xs">{flight.paxRecovered}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
