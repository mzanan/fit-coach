import { shiftDay } from "@/lib/dates";
import { humanizeKey } from "@/lib/utils";

export type ReminderStatus = "overdue" | "upcoming";

export interface ReminderItem {
  type: string;
  label: string;
  status: ReminderStatus;
  due_day: string;
  last_day: string | null;
}

export interface ReminderRule {
  key: string;
  value: string;
}

export interface ReminderInputs {
  rules: ReminderRule[];
  lastPhotoDay: string | null;
  lastWaistDay: string | null;
  lastScanDay: string | null;
  today: string;
}

const UPCOMING_WINDOW_DAYS = 3;
const MAX_CADENCE_DAYS = 3650;
export const TREATMENT_END_SUFFIX = "_end_date";
const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

export const CADENCE_DEFS = [
  {
    type: "photo",
    label: "Progress photo",
    ruleKey: "photo_reminder_days",
    defaultDays: 28 as number | null,
  },
  {
    type: "waist",
    label: "Waist measurement",
    ruleKey: "waist_reminder_days",
    defaultDays: 14 as number | null,
  },
  {
    type: "inbody",
    label: "InBody scan",
    ruleKey: "inbody_reminder_days",
    defaultDays: null as number | null,
  },
] as const;

function cadenceDaysOf(
  raw: string | undefined,
  fallback: number | null,
): number | null {
  if (raw == null) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed === 0) return null;
  if (parsed > 0 && parsed <= MAX_CADENCE_DAYS) return parsed;
  return fallback;
}

function cadenceReminder(
  type: string,
  label: string,
  lastDay: string | null,
  cadenceDays: number,
  today: string,
): ReminderItem | null {
  if (!lastDay) return null;
  const dueDay = shiftDay(lastDay, cadenceDays);
  if (dueDay > shiftDay(today, UPCOMING_WINDOW_DAYS)) return null;
  return {
    type,
    label,
    status: dueDay <= today ? "overdue" : "upcoming",
    due_day: dueDay,
    last_day: lastDay,
  };
}

function treatmentEndReminders(
  rules: ReminderRule[],
  today: string,
): ReminderItem[] {
  return rules.flatMap((rule) => {
    if (!rule.key.endsWith(TREATMENT_END_SUFFIX)) return [];
    const prefix = rule.key.slice(0, -TREATMENT_END_SUFFIX.length);
    if (!prefix) return [];
    const dueDay = rule.value.trim();
    if (!DATE_SHAPE.test(dueDay)) return [];
    if (dueDay > shiftDay(today, UPCOMING_WINDOW_DAYS)) return [];
    return [
      {
        type: "treatment_end",
        label: humanizeKey(prefix),
        status: (dueDay <= today ? "overdue" : "upcoming") as ReminderStatus,
        due_day: dueDay,
        last_day: null,
      },
    ];
  });
}

export function upcomingReminders(inputs: ReminderInputs): ReminderItem[] {
  const ruleValue = (key: string) =>
    inputs.rules.find((rule) => rule.key === key)?.value;
  const lastDays = [
    inputs.lastPhotoDay,
    inputs.lastWaistDay,
    inputs.lastScanDay,
  ];
  const cadenceItems = CADENCE_DEFS.flatMap((def, index) => {
    const cadenceDays = cadenceDaysOf(ruleValue(def.ruleKey), def.defaultDays);
    if (!cadenceDays) return [];
    const item = cadenceReminder(
      def.type,
      def.label,
      lastDays[index],
      cadenceDays,
      inputs.today,
    );
    return item ? [item] : [];
  });
  return [
    ...cadenceItems,
    ...treatmentEndReminders(inputs.rules, inputs.today),
  ];
}
