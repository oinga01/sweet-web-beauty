// The store's reference time zone (Ontario). Admin date inputs ("YYYY-MM-DD")
// mean that day in Toronto, whatever the server's own time zone.

const ZONE = "America/Toronto";

/** UTC offset of Toronto on a given day, as "+HH:MM" / "-HH:MM". */
export function torontoOffset(date: Date): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, timeZoneName: "longOffset" })
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName")?.value;
  const match = /GMT([+-]\d{2}):?(\d{2})?/.exec(part ?? "");
  return match ? `${match[1]}:${match[2] ?? "00"}` : "-05:00";
}

/** "2026-12-01" → ISO instant of that day's start (or end) in Toronto. */
export function torontoDayToIso(day: string, edge: "start" | "end"): string {
  const noon = new Date(`${day}T12:00:00Z`);
  const time = edge === "start" ? "00:00:00" : "23:59:59";
  return new Date(`${day}T${time}${torontoOffset(noon)}`).toISOString();
}

/** ISO instant → "YYYY-MM-DD" as seen in Toronto (for date inputs). */
export function isoToTorontoDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
