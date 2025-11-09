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
  aircraftType: string;
  status: string;
  paxImpacted: number | string;
  paxRecovered: number | string;
}

interface FlightTableProps {
  selectedDate: Date;
}

export const FlightTable = ({ selectedDate }: FlightTableProps) => {
  const [flights, setFlights] = useState<Flight[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    console.log('FlightTable fetching for date:', dateStr);
    fetch(`/api/flights?date=${dateStr}`)
      .then(res => res.json())
      .then(data => {
        console.log('Received flights:', data.length);
        setFlights(data);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching flights:', err);
        setLoading(false);
      });
  }, [selectedDate]);

  if (loading) {
    return <div className="text-center p-8">Loading flights...</div>;
  }

  return (
    <div className="rounded-lg border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead className="font-semibold">Flight No.</TableHead>
            <TableHead className="font-semibold">Route</TableHead>
            <TableHead className="font-semibold">STD</TableHead>
            <TableHead className="font-semibold">ETD</TableHead>
            <TableHead className="font-semibold">STA</TableHead>
            <TableHead className="font-semibold">ETA</TableHead>
            <TableHead className="font-semibold">Aircraft Type</TableHead>
            <TableHead className="font-semibold">Disruption Status</TableHead>
            <TableHead className="font-semibold">PAX Impacted</TableHead>
            <TableHead className="font-semibold">PAX recovered</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {flights.map((flight, idx) => (
            <TableRow key={idx} className="hover:bg-muted/30">
              <TableCell className="font-medium text-primary">{flight.flightNo}</TableCell>
              <TableCell>{flight.route}</TableCell>
              <TableCell>{flight.std}</TableCell>
              <TableCell
                className={
                  flight.etd !== flight.std ? "text-destructive font-medium" : ""
                }
              >
                {flight.etd}
              </TableCell>
              <TableCell>{flight.sta}</TableCell>
              <TableCell
                className={
                  flight.eta !== flight.sta ? "text-destructive font-medium" : ""
                }
              >
                {flight.eta}
              </TableCell>
              <TableCell>{flight.aircraftType}</TableCell>
              <TableCell>
                <Badge variant="secondary" className="bg-muted text-muted-foreground">
                  {flight.status}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">{flight.paxImpacted}</TableCell>
              <TableCell className="text-muted-foreground">{flight.paxRecovered}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
