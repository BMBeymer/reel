import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { fullTitle, todayISO } from './format';
import { ENTRIES, readKey } from './keys';
import { ALERT_HOUR, awaitingService, planReleases } from './plan';
import { getService } from './tmdb';
import type { Entry } from './types';

/** Alerts are made on the phone itself. Nothing is sent to a server. */
export const SUPPORTED = Platform.OS === 'ios';
const ON = 'alerts.on.v1';
const TOLD = 'alerts.told.v1';
const TASK = 'check-streaming';
/** Few enough to finish in the short time iOS allows. */
const PER_CHECK = 25;

export const alertsOn = async () => SUPPORTED && (await AsyncStorage.getItem(ON)) === 'yes';

/** Says a title started streaming, once per title. */
export async function tellStreaming(found: { entry: Entry; service: string }[]) {
  if (!found.length || !(await alertsOn())) return;
  const told: string[] = JSON.parse((await AsyncStorage.getItem(TOLD)) ?? '[]');
  const fresh = found.filter((f) => !told.includes(f.entry.id));
  if (!fresh.length) return;
  await AsyncStorage.setItem(TOLD, JSON.stringify([...told, ...fresh.map((f) => f.entry.id)]));
  for (const { entry, service } of fresh) {
    await Notifications.scheduleNotificationAsync({
      content: { title: `${fullTitle(entry)} is now streaming`, body: `On ${service}` },
      trigger: null,
    });
  }
}

/** Runs now and then while the app is closed. It only reads the lists, so it cannot clash with the app. */
async function checkWhileClosed() {
  const [raw, key, on] = await Promise.all([AsyncStorage.getItem(ENTRIES), readKey(), alertsOn()]);
  if (!raw || !key || !on) return;
  const waiting = awaitingService(JSON.parse(raw), todayISO());
  // A different part of a long list each time.
  const start = waiting.length > PER_CHECK ? Math.floor(Math.random() * waiting.length) : 0;
  const some = [...waiting.slice(start), ...waiting.slice(0, start)].slice(0, PER_CHECK);
  const found: { entry: Entry; service: string }[] = [];
  await Promise.all(
    some.map(async (entry) => {
      const service = await getService(key, entry.kind, entry.tmdb!, true).catch(() => undefined);
      if (service) found.push({ entry, service });
    }),
  );
  await tellStreaming(found);
}

if (SUPPORTED) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
    }),
  });
  TaskManager.defineTask(TASK, async () => {
    try {
      await checkWhileClosed();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Makes the scheduled alerts match the list: adds, moves and removes as needed. */
export async function syncReleases(entries: Entry[]) {
  if (!(await alertsOn())) return;
  const plan = planReleases(entries, new Date());
  const keep = new Set(plan.map((a) => a.id));
  for (const old of await Notifications.getAllScheduledNotificationsAsync()) {
    if (!keep.has(old.identifier)) await Notifications.cancelScheduledNotificationAsync(old.identifier);
  }
  for (const a of plan) {
    const [y, m, d] = a.date.split('-').map(Number);
    // The same identifier replaces the earlier alert, so a changed date moves it.
    await Notifications.scheduleNotificationAsync({
      identifier: a.id,
      content: { title: a.title, body: a.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y, m - 1, d, ALERT_HOUR) },
    });
  }
}

/** Returns false if the phone's settings do not allow alerts. */
export async function turnOn(entries: Entry[]): Promise<boolean> {
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return false;
  await AsyncStorage.setItem(ON, 'yes');
  await syncReleases(entries);
  // Alerts on release day work without this, for phones with background refresh off.
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 12 * 60 }).catch(() => {});
  return true;
}

export async function turnOff() {
  await AsyncStorage.removeItem(ON);
  await Notifications.cancelAllScheduledNotificationsAsync();
  await BackgroundTask.unregisterTaskAsync(TASK).catch(() => {});
}
