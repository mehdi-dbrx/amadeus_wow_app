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

interface Event {
  [key: string]: any;
}

interface EventsTableProps {
  selectedDate: Date;
  onCountChange?: (count: number) => void;
  pageSize?: number;
  currentPage?: number;
}

export const EventsTable = ({ selectedDate, onCountChange, pageSize = 50, currentPage = 1 }: EventsTableProps) => {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [columns, setColumns] = useState<string[]>([]);

  useEffect(() => {
    setLoading(true);
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    console.log('EventsTable fetching for date:', dateStr);
    fetch(`/api/events?date=${dateStr}`)
      .then(res => res.json())
      .then(data => {
        console.log('Received events:', data.length);
        setEvents(data);
        onCountChange?.(data.length);
        // Extract column names and customize the order
        if (data.length > 0) {
          const cols = Object.keys(data[0]);
          // Replace 'date' with 'Date' and 'Time' as separate columns
          const customCols = cols.flatMap(col => 
            col === 'date' ? ['Date', 'Time'] : [col]
          );
          setColumns(customCols);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching events:', err);
        onCountChange?.(0);
        setLoading(false);
      });
  }, [selectedDate, onCountChange]);

  if (loading) {
    return <div className="text-center p-8">Loading events...</div>;
  }

  if (events.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-12 text-center">
        <div className="text-muted-foreground">
          <p className="text-lg font-semibold mb-2">No events found</p>
          <p className="text-sm">
            No events recorded for {format(selectedDate, 'MMMM d, yyyy')} in the mc.amadeus.events table.
          </p>
          <p className="text-xs mt-2">
            Try selecting a different date or check if the table has been populated with data.
          </p>
        </div>
      </div>
    );
  }

  const formatDatePart = (value: any) => {
    if (!value || typeof value !== 'string') return 'N/A';
    try {
      const dateObj = new Date(value);
      const year = dateObj.getFullYear();
      const month = String(dateObj.getMonth() + 1).padStart(2, '0');
      const day = String(dateObj.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch {
      return 'N/A';
    }
  };

  const formatTimePart = (value: any) => {
    if (!value || typeof value !== 'string') return 'N/A';
    try {
      const dateObj = new Date(value);
      const hours = String(dateObj.getHours()).padStart(2, '0');
      const minutes = String(dateObj.getMinutes()).padStart(2, '0');
      return `${hours}:${minutes}`;
    } catch {
      return 'N/A';
    }
  };

  const formatCellValue = (value: any) => {
    if (value === null || value === undefined) return 'N/A';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
  };

  const formatColumnName = (name: string) => {
    return name
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  // Calculate pagination
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedEvents = events.slice(startIndex, endIndex);

  return (
    <div className="rounded-lg border border-border bg-card overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            {columns.map((col) => (
              <TableHead key={col} className="font-semibold whitespace-nowrap text-xs">
                {formatColumnName(col)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginatedEvents.map((event, idx) => (
            <TableRow key={idx} className="hover:bg-muted/30">
              {columns.map((col) => {
                // Handle Date column
                if (col === 'Date') {
                  return (
                    <TableCell key={col} className="whitespace-nowrap text-xs">
                      {formatDatePart(event.date)}
                    </TableCell>
                  );
                }
                // Handle Time column
                if (col === 'Time') {
                  return (
                    <TableCell key={col} className="whitespace-nowrap text-xs">
                      {formatTimePart(event.date)}
                    </TableCell>
                  );
                }
                // Handle notification_type with Badge styling
                if (col === 'notification_type') {
                  return (
                    <TableCell key={col} className="text-xs">
                      <Badge variant="secondary" className="bg-muted text-muted-foreground text-xs px-1.5 py-0.5">
                        {formatCellValue(event[col])}
                      </Badge>
                    </TableCell>
                  );
                }
                // Handle expected_duration with primary color like flight number
                if (col === 'expected_duration') {
                  return (
                    <TableCell key={col} className="font-medium text-primary whitespace-nowrap text-xs">
                      {formatCellValue(event[col])}
                    </TableCell>
                  );
                }
                // Default rendering for other columns
                return (
                  <TableCell key={col} className="whitespace-nowrap text-xs">
                    {formatCellValue(event[col])}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

