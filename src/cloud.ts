import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { listBackups, saveBackup, unpack, type Contents, type Saved, type Store } from './backup';

const INSTALL = 'install.v1';

/** Missing in a browser, and in a build made without iCloud. */
const store = requireOptionalNativeModule<Store>('CloudStore');

export const cloudReady = () => {
  try {
    return !!store && store.sync();
  } catch {
    return false;
  }
};

async function installId() {
  let id = await AsyncStorage.getItem(INSTALL);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    await AsyncStorage.setItem(INSTALL, id);
  }
  return id;
}

export const backups = (): Saved[] => (cloudReady() ? listBackups(store!) : []);

/** The last one made on this phone. */
export async function lastHere(): Promise<Saved | undefined> {
  const id = await installId();
  return backups().find((b) => b.key.startsWith(`b/${id}/`));
}

export async function backUp(c: Contents, keepOld = false): Promise<Saved | undefined> {
  // An empty app has nothing to keep, and may be about to be restored.
  if (!cloudReady() || (!c.entries.length && !c.lists.length)) return undefined;
  return saveBackup(store!, await installId(), c, Date.now(), keepOld);
}

export function readBackup(key: string): Contents {
  const value = store?.get(key);
  if (!value) throw new Error('This backup is no longer in iCloud.');
  return unpack(value);
}
