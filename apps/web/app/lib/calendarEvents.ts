import { KIND_LABEL } from "@/app/components/Glyph";
import { PRIORITY_NAME, formatDuration, minutesBetween, type Block, type Busy, type Priority } from "@/app/lib/api";
import type { Event } from "@/components/ui/event-manager";

// Fixed-event colors are persisted as priority codes. Keep these wire values
// separate from the semantic category fills in the calendar.
const PRIORITY_COLOR: Record<number, string> = {
  1: "p1",
  2: "p2",
  3: "p3",
  4: "p4",
};

export const EXTERNAL_PREFIX = "external-";
export const FIXED_PREFIX = "fixed-";

const providerNames: Record<string, string> = {
  ical: "iCal", ics: "iCal", caldav: "CalDAV", google: "Google Calendar",
  outlook: "Outlook", buffer: "Buffer", manual: "Manual",
};

/** The ring, time grid and agenda share the same visual language. */
export function tone(event: Event) {
  return event.kind ?? (event.category === "Buffer" ? "buffer" : "fixed");
}

/** Convert backend Block[] to EventManager Event[] */
export function blocksToEvents(blocks: Block[]): Event[] {
  // The solver's stable chunk IDs are allocated before placement. Display
  // a sequence only for split work, ordered by when each session starts.
  const parts = new Map<string, Block[]>();
  const group = (block: Block) => `${block.intent_id}:${block.occurrence}`;
  for (const block of blocks) {
    const key = group(block);
    const sessions = parts.get(key);
    if (sessions) sessions.push(block);
    else parts.set(key, [block]);
  }
  const order = new Map<Block, string>();
  for (const sessions of parts.values()) {
    if (sessions.length < 2) continue;
    sessions.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    sessions.forEach((session, index) => order.set(session, `Part ${index + 1} of ${sessions.length}`));
  }
  return blocks.map((block) => {
    const tags: string[] = [PRIORITY_NAME[block.priority]];
    if (block.moved_from !== null && block.moved_from !== block.start) {
      tags.push("Moved");
    }
    if (block.energy) {
      tags.push(block.energy.charAt(0).toUpperCase() + block.energy.slice(1) + " Energy");
    }
    return {
      // Multiple chunks of the same occurrence (a long focus session split
      // into two sittings, say) share intent_id + occurrence — chunk has to
      // be part of the key too, or React sees duplicate ids and month view
      // (which lists several events per day cell) renders it visibly.
      id: `${block.intent_id}-${block.occurrence}-${block.chunk}`,
      title: block.title,
      description: [KIND_LABEL[block.kind], order.get(block), formatDuration(minutesBetween(block.start, block.end))].filter(Boolean).join(" · "),
      startTime: new Date(block.start),
      endTime: new Date(block.end),
      color: PRIORITY_COLOR[block.priority] || "p3",
      category: KIND_LABEL[block.kind],
      priority: block.priority,
      kind: block.kind,
      tags,
    };
  });
}

/** Imported commitments stay read-only. Locally created events have stable IDs
 *  and exact timestamps independent of the solver’s busy-slot boundaries. */
export function busyToEvents(busy: Busy[]): Event[] {
  return busy.map((event, index) => {
    const fixed = event.fixed;
    if (event.source === "fixed" && fixed) {
      const priority = ([1, 2, 3, 4] as Priority[]).find((p) => PRIORITY_COLOR[p] === fixed.color);
      return {
        id: FIXED_PREFIX + fixed.id + (fixed.repeat ? "@" + fixed.start : ""),
        editable: !fixed.repeat,
        series: fixed.repeat ? { ...fixed.repeat, masterId: FIXED_PREFIX + fixed.id } : undefined,
        title: fixed.title,
        description: fixed.description,
        startTime: new Date(fixed.start),
        endTime: new Date(fixed.end),
        category: fixed.category,
        color: fixed.color,
        tags: fixed.tags,
        priority,
      };
    }
    return {
      id: EXTERNAL_PREFIX + index,
      title: event.label || "Busy",
      description: providerNames[event.source.toLowerCase()] ?? event.source,
      startTime: new Date(event.start),
      endTime: new Date(event.end),
      color: "slate",
      category: event.source === "buffer" ? "Buffer" : "External",
      tags: ["Locked"],
      readOnly: true,
    };
  });
}
