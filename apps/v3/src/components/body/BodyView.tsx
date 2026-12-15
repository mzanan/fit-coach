"use client";

import { formatInTimeZone } from "date-fns-tz";
import { ScanLine } from "lucide-react";
import Link from "next/link";

import { BodySkeleton } from "@/components/body/BodySkeleton";
import { CompositionCard } from "@/components/body/CompositionCard";
import { InbodyGuidance } from "@/components/body/InbodyGuidance";
import { IntakeSinceScan } from "@/components/body/IntakeSinceScan";
import { Measurements } from "@/components/body/Measurements/Measurements";
import { RecompHero } from "@/components/body/RecompHero";
import { useBody } from "@/components/body/useBody";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Page } from "@/components/ui/Page";
import { Stat } from "@/components/ui/Stat";
import { Surface } from "@/components/ui/Surface";
import { profileTimezone } from "@/lib/dates";

export function BodyView() {
  const body = useBody();
  if (!body) return <BodySkeleton />;

  const { view, overview, reminders, measurements } = body;
  const { latest, delta, adherence, daily } = overview;
  const { today } = view;

  if (!latest) {
    return (
      <Page title="Body" description="Body composition from your InBody scans.">
        <EmptyState
          icon={ScanLine}
          title="No body scan yet"
          body="Import an InBody result and this screen shows what your diet and training are actually doing."
          action={
            <Button asChild>
              <Link href="/settings/scan">
                <ScanLine className="size-4" strokeWidth={1.5} />
                Import a scan
              </Link>
            </Button>
          }
        />

        {adherence ? (
          <IntakeSinceScan
            adherence={adherence}
            daily={daily}
            title="Last 14 days"
          />
        ) : null}

        <Measurements
          entries={measurements}
          reminders={reminders}
          today={today}
        />
      </Page>
    );
  }

  const takenAt = formatInTimeZone(
    latest.takenAt,
    profileTimezone(view.profile?.timezone),
    "d MMM yyyy",
  );

  return (
    <Page
      title="Body"
      description={`Scan from ${takenAt}${latest.device ? ` · ${latest.device}` : ""}`}
      action={
        <Button asChild variant="ghost" size="icon" aria-label="Import scan">
          <Link href="/settings/scan">
            <ScanLine className="size-[18px]" strokeWidth={1.5} />
          </Link>
        </Button>
      }
    >
      <RecompHero latest={latest} delta={delta} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Surface pad="compact">
          <Stat
            label="Skeletal muscle"
            value={latest.skeletalMuscleKg ?? null}
            unit="kg"
            delta={
              delta?.skeletalMuscleKg != null
                ? {
                    value: delta.skeletalMuscleKg,
                    goodDirection: "up",
                    unit: "kg",
                  }
                : undefined
            }
          />
        </Surface>
        <Surface pad="compact">
          <Stat
            label="Body fat"
            value={latest.bodyFatKg ?? null}
            unit="kg"
            delta={
              delta?.bodyFatKg != null
                ? {
                    value: delta.bodyFatKg,
                    goodDirection: "down",
                    unit: "kg",
                  }
                : undefined
            }
          />
        </Surface>
        <Surface pad="compact">
          <Stat
            label="Visceral fat"
            value={latest.visceralFatLevel ?? null}
            hint="Healthy under 10"
          />
        </Surface>
        <Surface pad="compact">
          <Stat
            label="Waist"
            value={latest.waistCircumferenceCm ?? null}
            unit="cm"
          />
        </Surface>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <CompositionCard scan={latest} />
        <InbodyGuidance scan={latest} targets={view.targets} />
      </div>

      {adherence ? (
        <IntakeSinceScan
          adherence={adherence}
          daily={daily}
          title={delta ? "Between scans" : "Since the scan"}
        />
      ) : null}

      <Measurements
        entries={measurements}
        reminders={reminders}
        today={today}
      />
    </Page>
  );
}
