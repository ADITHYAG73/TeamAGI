// App shell: hash routing (so Android back / iOS swipe work), persistence, offline pill, update toast.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { fetchPublicConfig } from './api';
import { LESSON_BY_ID } from './content';
import { initAudio } from './feedbackFx';
import { completeLesson, isUnlocked, nextLessonId, reconcileCompletion, sessionReducer, startSession, type SessionEvent } from './machine';
import { BottomNav, type NavTab } from './screens/BottomNav';
import { JoinScreen } from './screens/JoinScreen';
import { JourneyComplete } from './screens/JourneyComplete';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { LessonMap } from './screens/LessonMap';
import { ProfileSheet } from './screens/ProfileSheet';
import { SettingsSheet } from './screens/SettingsSheet';
import { SquadSheet } from './screens/SquadSheet';
import { Welcome } from './screens/Welcome';
import { todayUtc } from './social';
import { SocialController, type SocialProfile } from './socialStore';
import { Store } from './storage';
import { LESSON_IDS, type AttemptRecord, type LessonId, type Progress } from './types';

// The player (canvases, evaluator, Coach client) is split out to keep the initial bundle small.
// The service worker precaches the chunk, so it still works offline.
const loadPlayer = () => import('./LessonPlayer');
const LessonPlayer = lazy(() => loadPlayer().then((m) => ({ default: m.LessonPlayer })));

export type Route =
  | { name: 'welcome' }
  | { name: 'map' }
  | { name: 'lesson'; id: LessonId }
  | { name: 'done' }
  | { name: 'leaderboard' }
  | { name: 'join'; code: string };

export function parseRoute(hash: string): Route | null {
  const h = hash.replace(/^#\/?/, '');
  if (h === '') return null;
  if (h === 'welcome') return { name: 'welcome' };
  if (h === 'map') return { name: 'map' };
  if (h === 'done') return { name: 'done' };
  if (h === 'leaderboard') return { name: 'leaderboard' };
  const j = /^join\/([^/?#]+)\/?$/.exec(h);
  if (j) {
    try {
      return { name: 'join', code: decodeURIComponent(j[1]) };
    } catch {
      return { name: 'join', code: j[1] };
    }
  }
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [squadOpen, setSquadOpen] = useState(false);
  const [ctrl, setCtrl] = useState<SocialController | null>(null);
  const [social, setSocial] = useState<SocialProfile | null>(null);
  const [coachLive, setCoachLive] = useState<boolean | null>(null);
  const ctrlRef = useRef<SocialController | null>(null);
  const processedEventAttempts = useRef(new Set<string>());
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

  // Unlock Web Audio on the first pointer/key gesture (browser autoplay policy).
  useEffect(() => {
    const unlock = () => initAudio();
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Read public config once (tolerant/offline): tells us whether the Coach is live or quick-take.
  useEffect(() => {
    let alive = true;
    void fetchPublicConfig().then((cfg) => {
      if (alive && cfg) setCoachLive(cfg.coachLive);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Boot: open storage, load progress + attempts + optional social profile.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const s = await Store.open();
      s.onWriteError = () => setSaveFailed(true);
      const c = new SocialController(s);
      const [p, a, prof] = await Promise.all([s.loadProgress(), s.listAttempts(), c.init()]);
      if (!alive) return;
      console.debug('[app] storage', s.backend, 'attempts', a.length, 'profile', prof ? 'yes' : 'no');
      ctrlRef.current = c;
      setStore(s);
      setProgress(p);
      setAttempts(a);
      setCtrl(c);
      setSocial(prof);
      if (s.backend === 'memory') setSaveFailed(true);
      if (prof) {
        // Once per UTC day, and only when the same-day event isn't already queued.
        c.recordEvent('daily_active', todayUtc());
        // Replay any local achievements the server hasn't recorded yet (server dedupes).
        c.reconcileProgress({ completed: p.completed, attempts: a });
        if (navigator.onLine) void c.refreshMe();
        void c.flush();
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Re-render whenever the social controller updates the profile.
  useEffect(() => {
    if (!ctrl) return;
    return ctrl.subscribe(() => setSocial(ctrl.getProfile()));
  }, [ctrl]);

  // Retry queued events (and refresh stats) when the connection comes back.
  useEffect(() => {
    if (!ctrl) return;
    const onOnline = () => {
      void ctrl.flush();
      void ctrl.refreshMe();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [ctrl]);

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

  // Save completion as soon as a lesson's last step is done (not only when the learner taps
  // Next / Back to map on the completion sheet), and post the lesson_complete event once.
  useEffect(() => {
    if (!progress) return;
    const reconciled = reconcileCompletion(progress);
    if (reconciled === progress) return;
    const id = progress.session!.lessonId;
    console.debug('[app] lesson complete', id);
    ctrlRef.current?.recordEvent('lesson_complete', id);
    setProgress(reconciled);
  }, [progress]);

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
      // Social events: once per attempt id, only for correct outcomes, never blocking the UI.
      if (a.outcome === 'correct' && !processedEventAttempts.current.has(a.id)) {
        if (a.stepId.endsWith('.stretch')) {
          processedEventAttempts.current.add(a.id);
          ctrlRef.current?.recordEvent('stretch_solved', a.lessonId);
        } else {
          const step = LESSON_BY_ID[a.lessonId]?.steps.find((s) => s.id === a.stepId);
          if (step?.kind === 'explain' || a.stepId.endsWith('.explain')) {
            processedEventAttempts.current.add(a.id);
            ctrlRef.current?.recordEvent('explain_correct', a.lessonId);
          }
        }
      }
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
    screen = (
      <JourneyComplete
        completed={progress.completed}
        attempts={attempts}
        onMap={() => go('#/map')}
        onOpen={openLesson}
        social={social}
        onNeedProfile={() => setProfileOpen(true)}
      />
    );
  } else if (r.name === 'join') {
    screen = ctrl ? (
      <JoinScreen
        rawCode={r.code}
        ctrl={ctrl}
        profile={social}
        online={online}
        local={{ completed: progress.completed, attempts }}
        onMap={() => go('#/map')}
        onLeaderboard={() => go('#/leaderboard')}
      />
    ) : (
      <div className="screen boot" aria-busy="true" />
    );
  } else if (r.name === 'leaderboard') {
    screen = ctrl ? (
      <LeaderboardScreen
        ctrl={ctrl}
        profile={social}
        online={online}
        onBack={() => go('#/map')}
        onOpenSquad={() => setSquadOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />
    ) : (
      <div className="screen boot" aria-busy="true" />
    );
  } else if (r.name === 'lesson') {
    const lessonId = r.id;
    const session = progress.session?.lessonId === lessonId ? progress.session : null;
    if (!session) {
      // Deep link / reload into a lesson without a session: the effect above starts it.
      screen = <div className="screen boot" />;
    } else {
      const completedAfter = progress.completed.includes(lessonId) ? progress.completed : [...progress.completed, lessonId];
      const nextId = nextLessonId(completedAfter);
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
          social={social}
          onNeedProfile={() => setProfileOpen(true)}
          nextLesson={nextId ? LESSON_BY_ID[nextId] : null}
          coachLive={coachLive}
          onComplete={(id, next) => {
            if (!progress.completed.includes(id)) ctrlRef.current?.recordEvent('lesson_complete', id);
            const p2 = completeLesson({ ...progress, carried: { ...(progress.carried ?? {}), ...session.carried } }, id);
            if (next === 'next') {
              const nid = nextLessonId(p2.completed);
              if (!nid) {
                setProgress(p2);
                go('#/done');
              } else {
                setProgress({ ...p2, session: startSession(nid, 0, p2.carried ?? {}) });
                go(`#/lesson/${nid}`);
              }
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
        social={social}
        onOpenProfile={() => setProfileOpen(true)}
        onLeaderboard={() => go('#/leaderboard')}
        onOpenSquad={() => setSquadOpen(true)}
        onDone={() => go('#/done')}
      />
    );
  }

  const showNav = r.name === 'map' || r.name === 'leaderboard';
  const navActive: NavTab | null = squadOpen ? 'squad' : profileOpen ? 'profile' : r.name === 'leaderboard' ? 'leaderboard' : r.name === 'map' ? 'learn' : null;

  return (
    <div className={'app' + (showNav ? ' has-nav' : '')}>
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
      {showNav && (
        <BottomNav
          active={navActive}
          onLearn={() => {
            setSquadOpen(false);
            setProfileOpen(false);
            go('#/map');
          }}
          onLeaderboard={() => {
            setSquadOpen(false);
            setProfileOpen(false);
            go('#/leaderboard');
          }}
          onSquad={() => {
            setProfileOpen(false);
            setSquadOpen(true);
          }}
          onProfile={() => {
            setSquadOpen(false);
            setProfileOpen(true);
          }}
        />
      )}
      {settingsOpen && (
        <SettingsSheet
          store={store}
          attempts={attempts}
          onClose={() => setSettingsOpen(false)}
          onOpenProfile={() => {
            setSettingsOpen(false);
            setProfileOpen(true);
          }}
          onReset={async () => {
            await store.resetAll();
            ctrlRef.current?.resetLocal();
            const fresh = await store.loadProgress();
            setAttempts([]);
            setProgress(fresh);
            setSettingsOpen(false);
            setProfileOpen(false);
            setSquadOpen(false);
            go('#/welcome');
          }}
        />
      )}
      {profileOpen && ctrl && (
        <ProfileSheet
          ctrl={ctrl}
          profile={social}
          online={online}
          local={{ completed: progress.completed, attempts }}
          onClose={() => setProfileOpen(false)}
          onOpenSquad={() => {
            setProfileOpen(false);
            setSquadOpen(true);
          }}
          onLeaderboard={() => {
            setProfileOpen(false);
            go('#/leaderboard');
          }}
        />
      )}
      {squadOpen && ctrl && (
        <SquadSheet
          ctrl={ctrl}
          profile={social}
          online={online}
          onClose={() => setSquadOpen(false)}
          onLeaderboard={() => {
            setSquadOpen(false);
            go('#/leaderboard');
          }}
          onNeedProfile={() => {
            setSquadOpen(false);
            setProfileOpen(true);
          }}
        />
      )}
    </div>
  );
}
