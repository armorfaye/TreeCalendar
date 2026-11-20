import { createEventInCalendarAsync } from "expo-calendar";
import { Platform } from "react-native";

type CalendarEvent = {
  title: string;
  startTime: number;
  endTime: number;
  allDay: boolean;
  timezone: string;
  venue?: string;
  address?: string;
  isOnline: boolean;
  url: string;
  description: string;
};

/** Opens the system "new event" sheet prefilled. Returns true when the student saved it. */
export async function addToCalendar(event: CalendarEvent): Promise<boolean> {
  if (Platform.OS === "web") {
    const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
    const params = new URLSearchParams({
      action: "TEMPLATE",
      text: event.title,
      dates: `${fmt(event.startTime)}/${fmt(event.endTime)}`,
      details: `${event.description.slice(0, 500)}\n\n${event.url}`,
      location: event.isOnline ? event.url : [event.venue, event.address].filter(Boolean).join(", "),
    });
    window.open(`https://calendar.google.com/calendar/render?${params}`, "_blank");
    return true;
  }
  const result = await createEventInCalendarAsync({
    title: event.title,
    startDate: new Date(event.startTime),
    endDate: new Date(event.endTime),
    allDay: event.allDay,
    timeZone: event.timezone,
    location: event.isOnline ? event.url : [event.venue, event.address].filter(Boolean).join(", "),
    url: event.url,
    notes: `${event.description.slice(0, 800)}\n\n${event.url}`,
  });
  return result.action === "saved";
}
