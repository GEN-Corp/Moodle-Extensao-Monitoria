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

function getSeedData(courseId) {
  const now = Date.now();
  return {
    monitors: [
      { id: 'mon-1', name: 'Ana Monitora', email: 'ana.monitora@ifsp.edu.br', workload: 6, active: true }
    ],
    slots: [
      {
        id: 'slot-1',
        title: 'Plantão Sprint 3 — Arquitetura e Dúvidas',
        monitor: 'Ana Monitora',
        modality: 'hibrido',
        location: 'Lab 03 - Campus Capivari',
        meetUrl: 'https://meet.google.com/gen-corp-ifsp',
        startTime: new Date(now + 3600 * 1000 * 24).toISOString().slice(0, 16),
        maxStudents: 10,
        status: 'open'
      }
    ],
    bookings: [],
    tickets: [
      {
        id: 't-1',
        subject: 'Exemplo: Dúvida sobre Arquitetura do Projeto',
        description: 'Como estruturar a entrega do MVP na Sprint 3?',
        author: 'Estudante Anônimo',
        isAnonymous: true,
        status: 'open',
        priority: 'medium',
        createdAt: new Date(now).toLocaleString('pt-BR'),
        messages: []
      }
    ],
    faqs: [
      {
        id: 'faq-1',
        question: 'Como acessar a sala do Google Meet da monitoria?',
        answer: 'Na aba Agenda & Agendamentos, clique no botão "Google Meet" do horário reservado 5 minutos antes.',
        pinned: true
      }
    ],
    courseId: String(courseId),
    updatedAt: now
  };
}

async function handleFirebaseRead(courseId) {
  const cfg = await getFirebaseConfig();
  if (!cfg.dbUrl) {
    const key = getLocalKey(courseId);
    const local = await chrome.storage.local.get([key]);
    if (!local[key]) {
      const seed = getSeedData(courseId);
      await chrome.storage.local.set({ [key]: seed });
      return { mode: 'local', state: seed };
    }
    return { mode: 'local', state: local[key] };
  }

  const endpoint = `${cfg.dbUrl}/monitoria/course_${encodeURIComponent(courseId)}.json`;
  const resp = await fetch(endpoint);
  if (!resp.ok) {
    throw new Error(`Firebase HTTP ${resp.status}`);
  }
  let state = await resp.json();
  if (!state) {
    state = getSeedData(courseId);
    await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state)
    });
  }
  return { mode: 'firebase', state };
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
