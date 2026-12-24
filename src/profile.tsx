import { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import type { Saved } from './backup';
import { shortDate, toISO } from './format';
import { SERVICES } from './services';
import { Body, SheetHead, type SheetProps } from './sheets';
import { useLibrary } from './store';
import { Action, Field, Label, LINE, Press, T, Toggles } from './ui';

export const ICONS: [string, string][] = [
  ['🐇', 'Rabbit'], ['🦈', 'Shark'], ['🐕', 'Dog'], ['🐈', 'Cat'], ['🦊', 'Fox'],
  ['🦉', 'Owl'], ['🐙', 'Octopus'], ['🦖', 'Dinosaur'], ['🐉', 'Dragon'], ['🧙', 'Wizard'],
  ['🧛', 'Vampire'], ['👽', 'Alien'], ['👾', 'Space monster'], ['🤖', 'Robot'], ['🧑‍🚀', 'Astronaut'],
];

/** The person's icon, or the first letter of their name until they choose one. */
export function Avatar({ size = 36 }: { size?: number }) {
  const { profile } = useLibrary();
  const letter = profile.name.trim().slice(0, 1).toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: profile.icon ? LINE : '#fff', backgroundColor: profile.icon ? LINE : '#000', alignItems: 'center', justifyContent: 'center' }}>
      <T allowFontScaling={false} style={{ fontSize: size * (profile.icon ? 0.55 : 0.45), lineHeight: size * 0.75, textAlign: 'center' }}>
        {profile.icon || letter || '?'}
      </T>
    </View>
  );
}

export function whenText(at: number) {
  const d = new Date(at);
  return `${shortDate(toISO(d))} at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}
export const backupText = (b: Saved) =>
  `${whenText(b.at)}, ${b.entries} titles${b.lists ? `, ${b.lists} ${b.lists === 1 ? 'list' : 'lists'}` : ''}`;

export function confirmRestore(b: Saved, onYes: () => void) {
  const question = `Restore the backup from ${whenText(b.at)}?`;
  const detail = 'It replaces everything in the app. What is here now is backed up first.';
  if (Platform.OS === 'web') {
    if (window.confirm(`${question} ${detail}`)) onYes();
    return;
  }
  Alert.alert(question, detail, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Restore', style: 'destructive', onPress: onYes },
  ]);
}

export function ProfileSheet({ back }: SheetProps) {
  const { profile, setProfile, cloud, lastBackup, backUpNow, restore, listCloud, entries, lists } = useLibrary();
  const [name, setName] = useState(profile.name);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [note, setNote] = useState<string>();
  useEffect(() => setSaved(listCloud()), [listCloud, lastBackup]);
  const names = SERVICES.map((s) => s.name);

  const run = (work: () => Promise<string>) => work().then(setNote, (e) => setNote((e as Error).message));

  return (
    <>
      <SheetHead left="Done" onLeft={back} />
      <Body>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <Avatar size={64} />
          <Field accessibilityLabel="Your name" value={name} onChangeText={(v) => { setName(v); setProfile({ name: v }); }} placeholder="Your name" maxLength={40} style={{ flex: 1, fontSize: 22, lineHeight: 28 }} />
        </View>

        <Label>Picture</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {ICONS.map(([icon, label]) => (
            <Press key={icon} label={label} selected={profile.icon === icon} onPress={() => setProfile({ icon })} style={{ width: '20%', height: 60, alignItems: 'center' }}>
              <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: profile.icon === icon ? '#fff' : '#000', alignItems: 'center', justifyContent: 'center' }}>
                <T allowFontScaling={false} style={{ fontSize: 28, lineHeight: 38 }}>{icon}</T>
              </View>
            </Press>
          ))}
        </View>

        <Label>Streaming services you have</Label>
        <T dim>Pick for me only suggests titles on these. They are also shown first when a title is on several.</T>
        <Toggles options={names} value={profile.services} onChange={(v) => setProfile({ services: names.filter((n) => v.includes(n)) })} />

        <Label>iCloud backup</Label>
        {!cloud ? (
          <T dim>{Platform.OS === 'web' ? 'iCloud backup works only in the iPhone app.' : 'iCloud is not available. Check that you are signed in to iCloud in your phone settings.'}</T>
        ) : (
          <>
            <T>Your lists and profile are backed up by themselves after each change. iOS sends them to iCloud when it can.</T>
            <T style={{ marginTop: 4 }}>{lastBackup ? `Last backup: ${backupText(lastBackup)}` : 'Nothing backed up from this phone yet.'}</T>
            <Action title="Back up now" disabled={!entries.length && !lists.length} onPress={() => run(async () => { await backUpNow(); return 'Backed up.'; })} />
            {!!saved.length && <Action title={showAll ? 'Hide backups' : `Restore a backup (${saved.length})`} onPress={() => setShowAll(!showAll)} />}
            {showAll && saved.map((b) => (
              <Press key={b.key} onPress={() => confirmRestore(b, () => run(async () => { await restore(b.key); setShowAll(false); return 'Restored.'; }))}>
                <T>{backupText(b)}</T>
              </Press>
            ))}
          </>
        )}
        {note && <T style={{ marginTop: 8 }}>{note}</T>}
      </Body>
    </>
  );
}
