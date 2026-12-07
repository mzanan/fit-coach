import { formatInTimeZone } from "date-fns-tz";

import { EmptyState } from "@/components/ui/EmptyState";
import { Pill } from "@/components/ui/Pill";
import { Surface } from "@/components/ui/Surface";
import { eventDetailText } from "@/lib/aiEventDetail";
import type { AiEvent } from "@/types/aiEvents";

const KIND_LABEL: Record<AiEvent["kind"], string> = {
  write_requested_unresolved: "Write not confirmed",
  tool_repair: "Tool call repaired",
  turn_limit_hit: "Turn limit reached",
  rate_limited: "Provider rate limit",
  cron_maintenance: "Nightly maintenance",
  exchange: "Model call",
  fact_extraction_failed: "Fact extraction failed",
  write_claimed_not_run: "Claimed a write it never ran",
  tools_unavailable: "Model without tools",
  tool_gate: "Tool gate stepped in",
  provider_error: "Provider error",
};

function labelFor(event: AiEvent): string {
  if (event.kind === "tool_repair" && event.detail?.startsWith("unrepairable")) {
    return "Tool call could not be repaired";
  }
  return KIND_LABEL[event.kind];
}

const KIND_TONE: Record<AiEvent["kind"], "muted" | "brand"> = {
  write_requested_unresolved: "muted",
  tool_repair: "muted",
  turn_limit_hit: "muted",
  rate_limited: "muted",
  cron_maintenance: "brand",
  exchange: "muted",
  fact_extraction_failed: "muted",
  write_claimed_not_run: "muted",
  tools_unavailable: "muted",
  tool_gate: "muted",
  provider_error: "muted",
};

export function AiEventsList({
  events,
  timezone,
}: {
  events: AiEvent[];
  timezone: string;
}) {
  if (!events.length) {
    return (
      <EmptyState
        title="No events yet"
        body="Things worth knowing about the AI layer show up here: a rate limit, a turn cap, a tool call that needed repair."
      />
    );
  }

  return (
    <Surface list>
      {events.map((event) => {
        const detail = eventDetailText(event);
        return (
          <div key={event._id} className="flex items-start gap-3 px-card py-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Pill tone={KIND_TONE[event.kind]}>{labelFor(event)}</Pill>
                {event.model ? (
                  <span className="truncate text-meta text-muted-foreground">
                    {event.model}
                  </span>
                ) : null}
              </div>
              {detail ? (
                <p className="mt-1 truncate text-meta text-muted-foreground">
                  {detail}
                </p>
              ) : null}
            </div>
            <span className="shrink-0 text-meta text-muted-foreground">
              {formatInTimeZone(event.createdAt, timezone, "d MMM, HH:mm")}
            </span>
          </div>
        );
      })}
    </Surface>
  );
}
