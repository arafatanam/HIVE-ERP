// On-duty tracking: an Android foreground service (a visible notification) that keeps sending the phone's
// location every few minutes while the person is checked in, even with the app closed or the screen off.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { ping } from './api';

export const TASK = 'hive-on-duty-location';

TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error || !data) return;
  const { locations } = data as { locations: Location.LocationObject[] };
  const l = locations.at(-1);
  if (l) await ping({ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy, at: new Date(l.timestamp).toISOString() }).catch(() => {});
});

/** Ask for "Allow all the time" location; Android shows its own screens for it. */
export async function permitted() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.status === 'granted';
}

export async function startTracking(minutes: number) {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) return;
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: minutes * 60_000,
    distanceInterval: 0,
    deferredUpdatesInterval: minutes * 60_000,
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: 'HIVE: on duty',
      notificationBody: `Your location is shared with the office every ${minutes} minutes until you check out.`,
      notificationColor: '#FF931D',
    },
  });
}

export async function stopTracking() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
}
