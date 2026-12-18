// HIVE Field: check in and out at the site, and (for field staff HR has chosen, with their consent) share the
// location every few minutes while on duty. Everything is checked on the server: the site radius, who is tracked.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import { DEFAULT_SERVER, session, signIn, signOut, status as getStatus, setConsent, check, type Status } from './api';
import { permitted, startTracking, stopTracking } from './tracking';

const C = { bg: '#FAF6F1', ink: '#16100C', mute: '#6E645C', line: '#E6DED3', orange: '#FF931D', red: '#B3261E', green: '#2E6B3F', panel: '#FFFFFF' };
const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');

export default function App() {
  const [signed, setSigned] = useState<boolean | null>(null);
  useEffect(() => { session().then(s => setSigned(!!s)); }, []);
  return (
    <SafeAreaView style={s.page}>
      <StatusBar style="dark" />
      {signed === null ? <ActivityIndicator style={{ marginTop: 80 }} /> : signed ? <Home onOut={() => setSigned(false)} /> : <SignIn onIn={() => setSigned(true)} />}
    </SafeAreaView>
  );
}

function SignIn({ onIn }: { onIn: () => void }) {
  const [server, setServer] = useState(DEFAULT_SERVER), [u, setU] = useState(''), [p, setP] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); try { await signIn(server, u, p); onIn(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <ScrollView contentContainerStyle={s.body}>
      <Text style={s.brand}>H I V E</Text>
      <Text style={s.h1}>Field</Text>
      <Text style={s.label}>Username</Text>
      <TextInput style={s.input} autoCapitalize="none" autoCorrect={false} value={u} onChangeText={setU} />
      <Text style={s.label}>Password</Text>
      <TextInput style={s.input} secureTextEntry value={p} onChangeText={setP} />
      <Text style={s.label}>Server</Text>
      <TextInput style={s.input} autoCapitalize="none" value={server} onChangeText={setServer} />
      {!!err && <Text style={s.err}>{err}</Text>}
      <Btn label={busy ? 'Signing in…' : 'Sign in'} onPress={go} disabled={busy || !u || !p} />
    </ScrollView>
  );
}

function Home({ onOut }: { onOut: () => void }) {
  const [st, setSt] = useState<Status | null>(null), [busy, setBusy] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const onDuty = !!st?.today?.check_in && !st?.today?.check_out;

  const load = useCallback(async () => {
    try { setSt(await getStatus()); } catch (e: any) { setErr(e.message); if (/sign in/i.test(e.message)) onOut(); }
  }, [onOut]);
  useEffect(() => { load(); }, [load]);
  // Coming back to the app (e.g. after a check-in on the web, or a phone restart) shows the current state.
  useEffect(() => { const sub = AppState.addEventListener('change', a => { if (a === 'active') load(); }); return () => sub.remove(); }, [load]);
  const [pulling, setPulling] = useState(false);
  const pull = async () => { setPulling(true); await load(); setPulling(false); };
  // Keep the background service in step with the server: on while on duty, tracked and consenting; off otherwise.
  useEffect(() => {
    if (!st) return;
    (async () => {
      if (onDuty && st.tracked && st.consent) { if (await permitted()) await startTracking(st.minutes); else setErr('Allow location “All the time” for HIVE Field in the phone settings, so it can share while on duty.'); }
      else await stopTracking();
    })().catch(e => setErr(String(e.message ?? e)));
  }, [st, onDuty]);

  const run = async (kind: 'in' | 'out') => {
    setBusy(kind); setErr(''); setMsg('');
    try {
      if ((await Location.requestForegroundPermissionsAsync()).status !== 'granted') throw new Error('Allow location to check in.');
      const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const r = await check(kind, { lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy });
      setMsg(`${kind === 'in' ? 'Checked in' : 'Checked out'}${r.site ? ` at ${r.site.name}` : ''}.`);
      await load();
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  };
  const consent = async (on: boolean) => { setErr(''); try { setSt(await setConsent(on)); } catch (e: any) { setErr(e.message); } };

  if (!st) return <ActivityIndicator style={{ marginTop: 80 }} />;
  return (
    <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[C.orange]} />}>
      <Text style={s.brand}>H I V E</Text>
      <Text style={s.h1}>Hello, {st.name.split(' ')[0]}</Text>
      {!st.linked && <Text style={s.err}>Your sign-in is not linked to an employee record. Ask HR.</Text>}
      <View style={s.card}>
        <Text style={s.label}>Today</Text>
        <Text style={s.big}>{st.today?.check_in ? (st.today.check_out ? 'Checked out' : 'On duty') : 'Not checked in'}</Text>
        <Text style={s.mute}>{st.today?.check_in ? `In ${time(st.today.check_in)}` : ''}{st.today?.check_out ? ` · out ${time(st.today.check_out)}` : ''}{st.today?.site ? ` · ${st.today.site}` : ''}</Text>
      </View>
      {!st.today?.check_in && <Btn label={busy === 'in' ? 'Finding you…' : 'Check in'} onPress={() => run('in')} disabled={!!busy} />}
      {onDuty && <Btn label={busy === 'out' ? 'Finding you…' : 'Check out'} onPress={() => run('out')} disabled={!!busy} ghost />}
      {!!msg && <Text style={s.ok}>{msg}</Text>}
      {!!err && <Text style={s.err}>{err}</Text>}
      {st.tracked && (
        <View style={s.card}>
          <Text style={s.label}>On-duty location</Text>
          {st.consent ? <>
            <Text style={s.mute}>While you are checked in, your location goes to the office every {st.minutes} minutes, even with the app closed. A notification shows while it is on. It stops when you check out.</Text>
            <Btn label="Stop sharing my location" onPress={() => Alert.alert('Stop sharing?', 'HR asked for your location on duty. Tell them if you stop.', [{ text: 'Cancel' }, { text: 'Stop', style: 'destructive', onPress: () => consent(false) }])} ghost />
          </> : <>
            <Text style={s.mute}>HR has set you up as field staff. With your agreement, your location is shared every {st.minutes} minutes while you are on duty, and never after you check out.</Text>
            <Btn label="I agree" onPress={() => consent(true)} />
          </>}
        </View>
      )}
      <Pressable onPress={async () => { await stopTracking(); await signOut(); onOut(); }}><Text style={[s.mute, { textAlign: 'center', marginTop: 24 }]}>Sign out</Text></Pressable>
    </ScrollView>
  );
}

function Btn({ label, onPress, disabled, ghost }: { label: string; onPress: () => void; disabled?: boolean; ghost?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [s.btn, ghost && s.ghost, (disabled || pressed) && { opacity: 0.6 }]}>
      <Text style={[s.btnText, ghost && { color: C.ink }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  body: { padding: 22, paddingTop: 48, gap: 12 },
  brand: { letterSpacing: 6, fontSize: 18, color: C.ink },
  h1: { fontSize: 28, fontWeight: '600', color: C.ink, marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '500', color: C.mute },
  input: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, fontSize: 16 },
  card: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 16, gap: 8 },
  big: { fontSize: 22, fontWeight: '600', color: C.ink },
  mute: { color: C.mute, fontSize: 14, lineHeight: 20 },
  btn: { backgroundColor: C.orange, borderRadius: 12, paddingVertical: 16, alignItems: 'center' },
  ghost: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line },
  btnText: { color: C.ink, fontWeight: '600', fontSize: 17 },
  err: { color: C.red }, ok: { color: C.green },
});
