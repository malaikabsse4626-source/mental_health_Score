import { queryOptions } from "@tanstack/react-query";

import {
  localApi,
  type ApiActivity,
  type ApiCheckin,
  type ApiConnection,
  type ApiReferralService,
  type ApiReminderSettings,
  type ApiSupportPlan,
} from "./local-api";
import { daysAgoKey } from "./insights";
import type { ActivityInput, CheckinInput } from "./validation";

export type Checkin = ApiCheckin;
export type Activity = ApiActivity;
export type Connection = ApiConnection;
export type ReferralService = ApiReferralService;
export type ReminderSettings = ApiReminderSettings;
export type SupportPlan = ApiSupportPlan;
export type ConsentKind = "privacy_policy" | "research" | "model_training";

export const DEFAULT_DAYS = 365;

export const checkinsQuery = (from: string = daysAgoKey(DEFAULT_DAYS)) =>
  queryOptions({
    queryKey: ["checkins", from],
    queryFn: () => localApi.checkins(from),
  });

export const activitiesQuery = (from: string = daysAgoKey(DEFAULT_DAYS)) =>
  queryOptions({
    queryKey: ["activities", from],
    queryFn: () => localApi.activities(from),
  });

export const referralServicesQuery = queryOptions({
  queryKey: ["referral-services"],
  queryFn: () => localApi.referralServices(),
  staleTime: 60 * 60_000,
});

export const connectionsQuery = queryOptions({
  queryKey: ["connections"],
  queryFn: () => localApi.connections(),
});

export const consentsQuery = queryOptions({
  queryKey: ["consents"],
  queryFn: () => localApi.consents(),
});

export const reminderSettingsQuery = queryOptions({
  queryKey: ["reminders"],
  queryFn: () => localApi.reminderSettings(),
});

export const supportPlanQuery = queryOptions({
  queryKey: ["support-plan"],
  queryFn: () => localApi.generateSupportPlan(),
  staleTime: 0,
});

export async function saveCheckin(input: CheckinInput) {
  await localApi.saveCheckin(input);
}

export async function deleteCheckin(id: string) {
  await localApi.deleteCheckin(id);
}

export async function saveActivity(input: ActivityInput & { id?: string | undefined }) {
  const { id, ...values } = input;
  await localApi.saveActivity(values, id);
}

export async function deleteActivity(id: string) {
  await localApi.deleteActivity(id);
}

export async function addConnection(appName: string, method: "manual" | "file_import") {
  await localApi.addConnection(appName, method);
}

export async function setConnectionStatus(id: string, connected: boolean) {
  await localApi.setConnectionStatus(id, connected);
}

export async function deleteConnectionData(id: string) {
  await localApi.deleteConnectionData(id);
}

export async function removeConnection(id: string) {
  await localApi.removeConnection(id);
}

export async function addUsage(
  connection: Connection,
  rows: { entry_date: string; minutes: number; sessions: number | null }[],
  source: "manual" | "import",
) {
  await localApi.addUsage(connection.id, rows, source);
}

export async function recordConsent(kind: ConsentKind, granted: boolean) {
  await localApi.recordConsent(kind, granted);
}

export async function saveReminderSettings(
  values: Pick<
    ReminderSettings,
    | "daily_checkin"
    | "missing_entries"
    | "weekly_summary"
    | "authorization_expiry"
    | "reminder_time"
  >,
) {
  await localApi.saveReminderSettings(values);
}

export async function collectMyData() {
  return localApi.exportData();
}

export function downloadFile(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
