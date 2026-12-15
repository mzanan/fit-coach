"use client";

import { formatInTimeZone } from "date-fns-tz";
import {
  CalendarDays,
  Database,
  FileText,
  MessageCircle,
  ScanLine,
  Target,
  User,
  UtensilsCrossed,
} from "lucide-react";

import { AiModelRow } from "@/components/settings/AiModelRow";
import { AnalyticsConsentRow } from "@/components/settings/AnalyticsConsentRow";
import { PushSubscribeRow } from "@/components/settings/PushSubscribeRow";
import { SignOutButton } from "@/components/settings/SignOutButton";
import { useSettingsIndex } from "@/components/settings/useSettingsIndex";
import { ListGroup, ListRow } from "@/components/ui/ListRow";
import { Page } from "@/components/ui/Page";
import { Skeleton } from "@/components/ui/Skeleton";
import { Surface } from "@/components/ui/Surface";
import { profileTimezone } from "@/lib/dates";
import { timezoneCity } from "@/lib/timezoneCity";

export function SettingsView({ email }: { email: string }) {
  const data = useSettingsIndex();

  if (!data) {
    return (
      <Page title="Settings" description={email}>
        <div>
          <Skeleton className="mb-2.5 h-3 w-10" />
          <Surface pad="none" className="h-28" />
        </div>
        <div>
          <Skeleton className="mb-2.5 h-3 w-10" />
          <Surface pad="none" className="h-56" />
        </div>
        <Surface pad="none" className="h-14" />
      </Page>
    );
  }

  const { view, latestScan } = data;
  const { profile, targets } = view;
  const timezone = profileTimezone(profile?.timezone);

  return (
    <Page title="Settings" description={email}>
      <ListGroup label="Library" enterIndex={0}>
        <ListRow href="/catalog" icon={UtensilsCrossed} label="Saved meals" />
        <ListRow href="/routine" icon={CalendarDays} label="Weekly routine" />
      </ListGroup>

      <ListGroup label="Plan" enterIndex={1}>
        <ListRow
          href="/settings/targets"
          icon={Target}
          label="Macro targets"
          value={
            targets ? `${Math.round(targets.calories_target)} kcal` : "Not set"
          }
        />
        <ListRow
          href="/settings/profile"
          icon={User}
          label="Profile"
          value={timezoneCity(timezone)}
          hint="Body data and when your day rolls over"
        />
      </ListGroup>

      <ListGroup label="Coach" enterIndex={2}>
        <AiModelRow />
        <ListRow
          href="/settings/coach"
          icon={MessageCircle}
          label="Coach rules"
          value={profile?.coachRules ? "Yours" : "Built-in"}
          hint="Method, kitchen, language, weekly summary"
        />
        <ListRow
          href="/settings/import"
          icon={FileText}
          label="Import from Markdown"
          hint="Turn notes into meals, workouts and rules"
        />
      </ListGroup>

      <ListGroup label="Data" enterIndex={3}>
        <ListRow
          href="/settings/scan"
          icon={ScanLine}
          label="InBody scan"
          value={
            latestScan
              ? formatInTimeZone(latestScan, timezone, "d MMM")
              : "No scans"
          }
        />
        <ListRow
          href="/settings/backup"
          icon={Database}
          label="Backup"
          hint="Export or restore everything"
        />
      </ListGroup>

      <PushSubscribeRow />

      <AnalyticsConsentRow />

      <ListGroup enterIndex={5}>
        <SignOutButton />
      </ListGroup>
    </Page>
  );
}
