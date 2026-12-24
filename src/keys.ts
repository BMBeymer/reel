import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const ENTRIES = 'entries.v1';

const FIRST_KEY = 'tmdb-key';
const KEY = 'tmdb-key-2';
/** Lets the background check read the key while the phone is locked. */
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export async function writeKey(key: string) {
  if (Platform.OS === 'web') return key ? AsyncStorage.setItem(KEY, key) : AsyncStorage.removeItem(KEY);
  if (key) await SecureStore.setItemAsync(KEY, key, OPTIONS);
  else await SecureStore.deleteItemAsync(KEY);
  await SecureStore.deleteItemAsync(FIRST_KEY);
}

export async function readKey(): Promise<string> {
  if (Platform.OS === 'web') return (await AsyncStorage.getItem(KEY)) ?? '';
  const key = await SecureStore.getItemAsync(KEY, OPTIONS);
  if (key) return key;
  // Saved by the first version of the app, in a way that could not be read while locked.
  const first = await SecureStore.getItemAsync(FIRST_KEY);
  if (first) await writeKey(first);
  return first ?? '';
}
