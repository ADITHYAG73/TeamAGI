// App shell: hash routing (so Android back / iOS swipe work), persistence, offline pill, update toast.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LESSON_BY_ID, LESSONS } from './content';
import { completeLesson, isUnlocked, sessionReducer, startSession, type SessionEvent } from './machine';
import { LessonMap } from './screens/LessonMap';
import { SettingsSheet } from './screens/SettingsSheet';
import { SpineComplete } from './screens/SpineComplete';
import { Welcome } from './screens/Welcome';
import { Store } from './storage';
import { LESSON_IDS, type AttemptRecord, type LessonId, type Progress } from './types';

// The player (canvases, evaluator, Coach client) is split out to keep the initial bundle small.
// The service worker precaches the chunk, so it still works offline.
const loadPlayer = () => import('./LessonPlayer');
const LessonPlayer = lazy(() => loadPlayer().then((m) => ({ default: m.LessonPlayer })));

type Route = { name: 'welcome' } | { name: 'map' } | { name: 'lesson'; id: LessonId } | { name: 'done' };

export function parseRoute(hash: string): Route | null {
  const h = hash.replace(/^#\/?/, '');
  if (h === '') return null;
  if (h === 'welcome') return { name: 'welcome' };
  if (h === 'map') return { name: 'map' };
  if (h === 'done') return { name: 'done' };
  const m = /^lesson\/([a-z_-]+)$/.exec(h);
  if (m && (LESSON_IDS as readonly string[]).includes(m[1])) return { name: 'lesson', id: m[1] as LessonId };
  return null;
}


export function App() {
  const [store, setStore] = useState<Store | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [route, setRoute] = useState<Route | null>(() => parseRoute(location.hash));
  const [online, setOnline] = useState(() => navigator.onLine);
  const [backOnline, setBackOnline] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);

  // Navigate: update the hash (history entry for back gestures) AND the route state in the same
  // batch as any progress update, so a render never sees new progress with a stale route.
  const go = useCallback((hash: string) => {
    if (location.hash !== hash) location.hash = hash;
    setRoute(parseRoute(hash));
  }, []);

  // Warm the player chunk while the learner reads the map.
  useEffect(() => {
    const t = window.setTimeout(() => void loadPlayer(), 300);
    return () => window.clearTimeout(t);
  }, []);

  // Boot: open storage, load progress + attempts.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const s = await Store.open();
      s.onWriteError = () => setSaveFailed(true);
      const [p, a] = await Promise.all([s.loadProgress(), s.listAttempts()]);
      if (!alive) return;
      console.debug('[app] storage', s.backend, 'attempts', a.length);
      setStore(s);
      setProgress(p);
      setAttempts(a);
      if (s.backend === 'memory') setSaveFailed(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(location.hash));
    const onOnline = () => {
      setOnline(true);
      setBackOnline(true);
      window.setTimeout(() => setBackOnline(false), 1500);
    };
    const onOffline = () => setOnline(false);
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('teamagi:update-ready', onUpdate);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('teamagi:update-ready', onUpdate);
    };
  }, []);

  // Write-through persistence (debounced so drags don't hammer IndexedDB).
  useEffect(() => {
    if (!store || !progress) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void store.saveProgress(progress), 200);
  }, [store, progress]);

  // Flush on hide so a closed tab keeps the latest step.
  useEffect(() => {
    const flush = () => {
      if (store && progress && document.visibilityState === 'hidden') void store.saveProgress(progress);
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, [store, progress]);

  const dispatch = useCallback((e: SessionEvent) => {
    setProgress((p) => {
      if (!p?.session) return p;
      const s = sessionReducer(p.session, e);
      if (s === p.session) return p;
      return { ...p, session: s, carried: { ...(p.carried ?? {}), ...s.carried } };
    });
  }, []);

  // Deep link / reload into a lesson with no matching session: start that lesson.
  const routeLesson = route?.name === 'lesson' ? route.id : null;
  useEffect(() => {
    if (!routeLesson || !progress) return;
    if (progress.session?.lessonId === routeLesson || !isUnlocked(routeLesson, progress.completed)) return;
    setProgress((p) => (p ? { ...p, session: startSession(routeLesson, 0, p.carried ?? {}) } : p));
  }, [routeLesson, progress]);

  const onAttempt = useCallback(
    (a: AttemptRecord) => {
      setAttempts((prev) => {
        const i = prev.findIndex((x) => x.id === a.id);
        if (i < 0) return [...prev, a];
        const next = [...prev];
        next[i] = a;
        return next;
      });
      void store?.addAttempt(a);
    },
    [store],
  );

  const openLesson = (id: LessonId) => {
    setProgress((p) => {
      if (!p) return p;
      if (p.session?.lessonId === id && p.session.phase !== 'complete') return p;
      return { ...p, session: startSession(id, 0, p.carried ?? {}) };
    });
    go(`#/lesson/${id}`);
  };

  if (!store || !progress) {
    return (
      <div className="screen boot" aria-busy="true">
        <p className="brand">TeamAGI</p>
      </div>
    );
  }

  // Resolve the route against progress.
  let r: Route = route ?? (progress.welcomeSeen ? { name: 'map' } : { name: 'welcome' });
  if (r.name === 'lesson' && !isUnlocked(r.id, progress.completed)) r = { name: 'map' };

  let screen;
  if (r.name === 'welcome') {
    screen = (
      <Welcome
        onStart={() => {
          setProgress({ ...progress, welcomeSeen: true });
          go('#/map');
        }}
      />
    );
  } else if (r.name === 'done') {
    screen = <SpineComplete completed={progress.completed} attempts={attempts} onMap={() => go('#/map')} />;
  } else if (r.name === 'lesson') {
    const lessonId = r.id;
    const session = progress.session?.lessonId === lessonId ? progress.session : null;
    if (!session) {
      // Deep link / reload into a lesson without a session: the effect below starts it.
      screen = <div className="screen boot" />;
    } else {
      screen = (
        <LessonPlayer
          key={lessonId}
          lesson={LESSON_BY_ID[lessonId]}
          session={session}
          learnerId={progress.learnerId}
          attempts={attempts}
          online={online}
          store={store}
          dispatch={dispatch}
          onAttempt={onAttempt}
          onExit={() => go('#/map')}
          onComplete={(id, next) => {
            const p2 = completeLesson({ ...progress, carried: { ...(progress.carried ?? {}), ...session.carried } }, id);
            const idx = LESSONS.findIndex((l) => l.id === id);
            if (next === 'next' && idx === LESSONS.length - 1) {
              setProgress(p2);
              go('#/done');
            } else if (next === 'next') {
              const nid = LESSONS[idx + 1].id;
              setProgress({ ...p2, session: startSession(nid, 0, p2.carried ?? {}) });
              go(`#/lesson/${nid}`);
            } else {
              setProgress(p2);
              go('#/map');
            }
          }}
        />
      );
    }
  } else {
    screen = (
      <LessonMap
        progress={progress}
        attempts={attempts}
        onOpen={openLesson}
        onSettings={() => setSettingsOpen(true)}
        updateReady={updateReady}
        onUpdate={() => window.dispatchEvent(new Event('teamagi:apply-update'))}
      />
    );
  }

  return (
    <div className="app">
      {!online && (
        <div className="pill pill-offline" role="status">
          Offline — lessons still work. Coach needs a connection.
        </div>
      )}
      {online && backOnline && (
        <div className="pill pill-online" role="status">
          Back online
        </div>
      )}
      {saveFailed && (
        <div className="banner" role="alert">
          Progress won’t be saved in this browsing mode.
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setSaveFailed(false)}>
            ✕
          </button>
        </div>
      )}
      <Suspense fallback={<div className="screen boot" aria-busy="true" />}>{screen}</Suspense>
      {settingsOpen && (
        <SettingsSheet
          store={store}
          attempts={attempts}
          onClose={() => setSettingsOpen(false)}
          onReset={async () => {
            await store.resetAll();
            const fresh = await store.loadProgress();
            setAttempts([]);
            setProgress(fresh);
            setSettingsOpen(false);
            go('#/welcome');
          }}
        />
      )}
    </div>
  );
}
