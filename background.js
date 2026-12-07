// Background Service Worker (MV3)
// Proxies Firebase Realtime Database REST requests to bypass Moodle page CSP/CORS restrictions.

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'FIREBASE_READ') {
    handleFirebaseRead(message.courseId)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'FIREBASE_WRITE') {
    handleFirebaseWrite(message.courseId, message.payload)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});

const DEFAULT_FIREBASE_DB_URL = 'https://monitoria-online-c177c-default-rtdb.firebaseio.com';

async function getFirebaseConfig() {
  const res = await chrome.storage.sync.get(['firebaseDbUrl', 'firebaseApiKey']);
  const customUrl = (res.firebaseDbUrl || '').trim().replace(/\/+$/, '');
  return {
    dbUrl: customUrl || DEFAULT_FIREBASE_DB_URL,
    apiKey: (res.firebaseApiKey || '').trim(),
  };
}

function getLocalKey(courseId) {
  return `monitoria_course_${courseId}`;
}

function getEmptyCourseState(courseId) {
  return {
    enabled: false,
    monitors: [],
    slots: [],
    bookings: [],
    tickets: [],
    faqs: [],
    courseId: String(courseId),
    updatedAt: Date.now()
  };
}

async function handleFirebaseRead(courseId) {
  const cfg = await getFirebaseConfig();
  if (!cfg.dbUrl) {
    const key = getLocalKey(courseId);
    const local = await chrome.storage.local.get([key]);
    return { mode: 'local', state: local[key] || getEmptyCourseState(courseId) };
  }

  const endpoint = `${cfg.dbUrl}/monitoria/course_${encodeURIComponent(courseId)}.json`;
  const resp = await fetch(endpoint);
  if (!resp.ok) {
    throw new Error(`Firebase HTTP ${resp.status}`);
  }
  const state = await resp.json();
  return { mode: 'firebase', state: state || getEmptyCourseState(courseId) };
}

async function handleFirebaseWrite(courseId, payload) {
  const cfg = await getFirebaseConfig();
  payload.updatedAt = Date.now();

  if (!cfg.dbUrl) {
    const key = getLocalKey(courseId);
    await chrome.storage.local.set({ [key]: payload });
    return { mode: 'local', state: payload };
  }

  const endpoint = `${cfg.dbUrl}/monitoria/course_${encodeURIComponent(courseId)}.json`;
  const resp = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!resp.ok) {
    throw new Error(`Firebase HTTP ${resp.status}`);
  }
  return { mode: 'firebase', state: payload };
}
