(() => {
  'use strict';

  const THEMES = {
    default: { label: 'Padrão Moodle', cls: '' },
    ifsp: { label: 'IFSP Verde', cls: 'gen-theme-ifsp' },
    dark: { label: 'Modo Escuro', cls: 'gen-theme-dark' },
    ocean: { label: 'Oceano', cls: 'gen-theme-ocean' }
  };

  let appState = null;
  let syncMode = 'local';
  let activeTab = 'overview';
  let activeRole = 'student';
  let activeTheme = 'default';
  let originalMainChildren = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applyTheme(themeKey) {
    activeTheme = THEMES[themeKey] ? themeKey : 'default';
    const root = document.documentElement;
    Object.values(THEMES).forEach((t) => {
      if (t.cls) root.classList.remove(t.cls);
    });
    if (THEMES[activeTheme].cls) {
      root.classList.add(THEMES[activeTheme].cls);
    }
  }

  function getCourseId() {
    const path = window.location.pathname;
    if (path.startsWith('/my') || path.startsWith('/login')) {
      return null;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('id') && path.includes('/course/')) {
      const id = params.get('id');
      return id !== '1' ? id : null;
    }
    if (params.get('courseid')) {
      const id = params.get('courseid');
      return id !== '1' ? id : null;
    }
    const bodyClasses = document.body.className || '';
    const match = bodyClasses.match(/course-(\d+)/);
    if (match && match[1] !== '1') {
      return match[1];
    }
    return null;
  }

  let customUserName = '';
  let detectedUserEmail = '';

  function detectMoodleTeacherInDom() {
    const inCourse = window.location.pathname.includes('/course/');
    const hasCourseEditMode = inCourse && Boolean(document.querySelector('input[name="setmode"], .editmode-switch-form'));
    const hasTeacherNav = Boolean(
      document.querySelector('.secondary-navigation a[href*="/course/edit.php"]') ||
      document.querySelector('.secondary-navigation a[href*="/course/admin.php"]') ||
      document.querySelector('.secondary-navigation a[href*="/backup/"]') ||
      document.querySelector('.secondary-navigation a[href*="/question/edit.php"]') ||
      document.querySelector('.secondary-navigation a[href*="/report/outline/"]') ||
      document.querySelector('.secondary-navigation a[href*="/report/log/"]')
    );
    return hasCourseEditMode || hasTeacherNav;
  }

  async function fetchCurrentMoodleEmail() {
    const profileLink =
      document.querySelector('#user-menu-toggle a[href*="user/profile.php"]') ||
      document.querySelector('.usermenu a[href*="user/profile.php"]') ||
      document.querySelector('a[href*="/user/profile.php"]');
    if (!profileLink || !profileLink.href) return '';

    const cacheKey = `gen_email_${window.location.origin}_${getMoodleUserName()}`;
    try {
      const cached = await chrome.storage.local.get([cacheKey]);
      if (cached[cacheKey]) return cached[cacheKey];

      const resp = await fetch(profileLink.href, { credentials: 'same-origin' });
      if (!resp.ok) return '';
      const html = await resp.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const mailEl = doc.querySelector('a[href^="mailto:"]');
      if (mailEl) {
        const email = mailEl.textContent.trim().toLowerCase();
        if (email.includes('@')) {
          await chrome.storage.local.set({ [cacheKey]: email });
          return email;
        }
      }
    } catch (_) {
      // Ignore network errors and keep student role fallback.
    }
    return '';
  }

  const ADMIN_EMAILS = ['nicolasazevedo.an@gmail.com'];

  function resolveEffectiveRole() {
    const email = (detectedUserEmail || '').toLowerCase().trim();
    if (ADMIN_EMAILS.includes(email) || detectMoodleTeacherInDom()) {
      return 'teacher';
    }
    if (email && appState && Array.isArray(appState.monitors)) {
      const isMonitor = appState.monitors.some(
        (m) => m.active && (m.email || '').toLowerCase().trim() === email
      );
      if (isMonitor) return 'monitor';
    }
    return 'student';
  }

  function getMoodleUserName() {
    if (customUserName) return customUserName;

    const candidates = [
      document.querySelector('#user-menu-toggle .usertext'),
      document.querySelector('.usermenu .usertext'),
      document.querySelector('[data-region="usermenu"] .usertext'),
      document.querySelector('#user-menu-toggle .userbutton span'),
    ];
    for (const el of candidates) {
      if (el) {
        const txt = el.textContent.trim();
        if (txt && !/notifica|mostrar todos/i.test(txt)) {
          return txt;
        }
      }
    }

    const avatar = document.querySelector('#user-menu-toggle img.userpicture, .usermenu img.userpicture');
    if (avatar && avatar.alt) {
      const cleaned = avatar.alt.replace(/^(Imagem de|Picture of)\s+/i, '').trim();
      if (cleaned) return cleaned;
    }

    const initials = document.querySelector('#user-menu-toggle .userinitials');
    if (initials && initials.getAttribute('title')) {
      return initials.getAttribute('title').trim();
    }

    return 'Estudante IFSP';
  }

  function sendBg(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (resp) => {
        resolve(resp || { ok: false, error: 'Sem resposta do service worker' });
      });
    });
  }

  async function loadCourseState(courseId) {
    const resp = await sendBg({ type: 'FIREBASE_READ', courseId });
    if (resp.ok && resp.data) {
      syncMode = resp.data.mode;
      appState = resp.data.state;
    }
  }

  async function saveCourseState(courseId) {
    const resp = await sendBg({ type: 'FIREBASE_WRITE', courseId, payload: appState });
    if (resp.ok && resp.data) {
      syncMode = resp.data.mode;
      appState = resp.data.state;
    }
  }

  function injectCourseTab(courseId) {
    const navList =
      document.querySelector('.secondary-navigation ul.nav-tabs') ||
      document.querySelector('.secondary-navigation ul.more-nav');

    if (navList && navList.offsetParent !== null) {
      if (document.getElementById('gen-monitoria-nav-item')) return;

      const li = document.createElement('li');
      li.id = 'gen-monitoria-nav-item';
      li.className = 'nav-item';
      li.setAttribute('role', 'none');

      const a = document.createElement('a');
      a.className = 'nav-link';
      a.href = '#monitoria';
      a.textContent = 'Monitoria';
      a.setAttribute('role', 'menuitem');
      a.addEventListener('click', async (e) => {
        e.preventDefault();
        navList.querySelectorAll('.nav-link').forEach((n) => n.classList.remove('active'));
        a.classList.add('active');
        await openMonitoriaWorkspace(courseId);
      });

      li.appendChild(a);
      const moreItem = navList.querySelector('.dropdownmoremenu');
      if (moreItem) {
        navList.insertBefore(li, moreItem);
      } else {
        navList.appendChild(li);
      }
      return;
    }

    // Fallback for course formats without visible secondary-navigation (e.g. format_tiles)
    if (document.getElementById('gen-monitoria-fab')) return;
    const fab = document.createElement('button');
    fab.id = 'gen-monitoria-fab';
    fab.type = 'button';
    fab.textContent = 'Monitoria';
    fab.title = 'Abrir Monitoria Online';
    fab.addEventListener('click', async () => {
      await openMonitoriaWorkspace(courseId);
    });
    document.body.appendChild(fab);
  }

  async function openMonitoriaWorkspace(courseId) {
    const regionMain = document.querySelector('#region-main') || document.querySelector('[role="main"]');
    if (!regionMain) return;

    const shouldKeepVisible = (el) => {
      if (!el || el.id === 'gen-monitoria-root') return true;
      if (el.classList?.contains('secondary-navigation') || el.querySelector?.('.secondary-navigation')) return true;
      if (el.matches?.('header, #page-header, .page-context-header')) return true;
      return false;
    };

    if (!originalMainChildren) {
      originalMainChildren = Array.from(regionMain.children).filter((el) => !shouldKeepVisible(el));
    }
    originalMainChildren.forEach((el) => {
      el.style.display = 'none';
    });

    let root = document.getElementById('gen-monitoria-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'gen-monitoria-root';
      regionMain.appendChild(root);
    }
    root.style.display = 'block';
    root.innerHTML = '<div class="gen-ext-card">Carregando Monitoria Online...</div>';

    await loadCourseState(courseId);
    renderWorkspace(root, courseId);
  }

  function closeMonitoriaWorkspace() {
    const root = document.getElementById('gen-monitoria-root');
    if (root) root.style.display = 'none';
    if (originalMainChildren) {
      originalMainChildren.forEach((el) => {
        el.style.display = '';
      });
    }
  }

  function isStaffRole() {
    return activeRole === 'teacher' || activeRole === 'monitor';
  }

  function getCourseTitle() {
    const h = document.querySelector('#page-header h1, .page-header-headings h1');
    return h ? h.textContent.trim() : 'Disciplina';
  }

  function isCourseMonitoringEnabled() {
    if (!appState) return false;
    return Boolean(appState.enabled) || (appState.monitors || []).some((m) => m.active);
  }

  function removeCourseEntryPoints() {
    document.getElementById('gen-monitoria-nav-item')?.remove();
    document.getElementById('gen-monitoria-fab')?.remove();
  }

  function syncCourseEntryPoint(courseId) {
    const enabled = isCourseMonitoringEnabled();
    if (activeRole !== 'teacher' && !enabled) {
      removeCourseEntryPoints();
      closeMonitoriaWorkspace();
      return;
    }
    injectCourseTab(courseId);
  }

  function renderWorkspace(root, courseId) {
    const userName = getMoodleUserName();
    const courseTitle = getCourseTitle();
    const state = appState || { enabled: false, monitors: [], slots: [], bookings: [], tickets: [], faqs: [] };
    state.monitors = state.monitors || [];
    state.slots = state.slots || [];
    state.bookings = state.bookings || [];
    state.tickets = state.tickets || [];
    state.faqs = state.faqs || [];
    const courseEnabled = isCourseMonitoringEnabled();

    const roleLabels = { student: 'Estudante', monitor: 'Monitor', teacher: 'Professor' };
    const statusLabels = {
      open: { text: 'Aberta', cls: 'bg-secondary text-white' },
      answered: { text: 'Respondida', cls: 'bg-info text-white' },
      escalated: { text: 'Escalada ao Professor', cls: 'bg-warning text-dark' },
      resolved: { text: 'Resolvida', cls: 'bg-success text-white' }
    };
    const tabs = [
      { id: 'overview', label: 'Visão Geral' },
      { id: 'schedule', label: 'Agenda & Agendamentos' },
      { id: 'doubts', label: 'Dúvidas & Fórum' },
      { id: 'faq', label: 'FAQ' },
      ...(isStaffRole() ? [{ id: 'attendance', label: 'Chamada & Presença' }] : []),
      ...(activeRole === 'teacher' ? [{ id: 'monitors', label: 'Gerenciar Monitores' }] : []),
      { id: 'personalize', label: 'Personalizar Moodle' }
    ];

    if (!tabs.some((t) => t.id === activeTab)) activeTab = 'overview';

    const openTickets = state.tickets.filter((t) => t.status === 'open' || t.status === 'escalated').length;
    const myBookings = state.bookings.filter((b) => b.user === userName && b.status === 'booked');

    let bodyHtml = '';

    if (activeTab === 'overview') {
      bodyHtml = `
        <div class="gen-ext-kpis">
          <div class="gen-ext-kpi">
            <div class="gen-ext-kpi-val">${state.slots.length}</div>
            <div class="gen-ext-kpi-lbl">Horários Disponíveis</div>
          </div>
          <div class="gen-ext-kpi">
            <div class="gen-ext-kpi-val">${myBookings.length}</div>
            <div class="gen-ext-kpi-lbl">Meus Agendamentos</div>
          </div>
          <div class="gen-ext-kpi">
            <div class="gen-ext-kpi-val">${openTickets}</div>
            <div class="gen-ext-kpi-lbl">Dúvidas Abertas</div>
          </div>
          <div class="gen-ext-kpi">
            <div class="gen-ext-kpi-val">${state.monitors.filter((m) => m.active).length}</div>
            <div class="gen-ext-kpi-lbl">Monitores Ativos</div>
          </div>
        </div>
        <div class="gen-ext-card">
          <h5>Meus Agendamentos e Presenças</h5>
          ${myBookings.length === 0
            ? '<p class="text-muted mb-0">Nenhum agendamento ativo. Acesse <strong>Agenda &amp; Agendamentos</strong> para reservar uma vaga.</p>'
            : `<table class="table table-sm mb-0">
                <thead><tr><th>Sessão</th><th>Data</th><th>Presença</th><th>Meet</th></tr></thead>
                <tbody>
                  ${myBookings.map((b) => {
                    const slot = state.slots.find((s) => s.id === b.slotId) || {};
                    const att = b.attendance === 'present' ? 'Presente' : b.attendance === 'absent' ? 'Falta' : 'Pendente';
                    return `<tr>
                      <td>${esc(slot.title || 'Monitoria')}</td>
                      <td>${esc((slot.startTime || '').replace('T', ' '))}</td>
                      <td><span class="gen-ext-badge bg-light border">${att}</span></td>
                      <td>${slot.meetUrl ? `<a href="${esc(slot.meetUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-primary">Entrar</a>` : '-'}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>`
          }
        </div>`;
    } else if (activeTab === 'schedule') {
      bodyHtml = `
        ${isStaffRole() ? `
        <div class="gen-ext-card">
          <h5>Cadastrar Novo Horário</h5>
          <form id="gen-form-slot" class="row g-2">
            <div class="col-md-4 mb-2">
              <input type="text" name="title" class="form-control" placeholder="Título (Ex.: Revisão Sprint)" required>
            </div>
            <div class="col-md-2 mb-2">
              <select name="modality" class="form-control">
                <option value="online">Online (Meet)</option>
                <option value="presencial">Presencial</option>
                <option value="hibrido">Híbrido</option>
              </select>
            </div>
            <div class="col-md-3 mb-2">
              <input type="datetime-local" name="startTime" class="form-control" required>
            </div>
            <div class="col-md-3 mb-2">
              <input type="url" name="meetUrl" class="form-control" value="https://meet.google.com/new" placeholder="Link Google Meet">
            </div>
            <div class="col-md-4 mb-2">
              <input type="text" name="location" class="form-control" placeholder="Sala física (se presencial)">
            </div>
            <div class="col-md-2 mb-2">
              <input type="number" name="maxStudents" class="form-control" value="10" min="1" max="100">
            </div>
            <div class="col-md-3 mb-2">
              <button type="submit" class="btn btn-primary w-100">Publicar Horário</button>
            </div>
          </form>
        </div>` : ''}
        <div class="gen-ext-card">
          <h5>Horários Disponíveis</h5>
          <div class="table-responsive">
            <table class="table table-sm mb-0">
              <thead><tr><th>Sessão</th><th>Monitor</th><th>Data</th><th>Modalidade</th><th>Vagas</th><th>Ação</th></tr></thead>
              <tbody>
                ${state.slots.map((s) => {
                  const booked = state.bookings.filter((b) => b.slotId === s.id && b.status === 'booked');
                  const mine = booked.some((b) => b.user === userName);
                  const rem = Math.max(0, (s.maxStudents || 10) - booked.length);
                  return `<tr>
                    <td><strong>${esc(s.title)}</strong></td>
                    <td>${esc(s.monitor)}</td>
                    <td>${esc((s.startTime || '').replace('T', ' '))}</td>
                    <td>
                      <span class="gen-ext-badge bg-info text-white">${esc(s.modality)}</span>
                      ${s.meetUrl ? `<div><a href="${esc(s.meetUrl)}" target="_blank" rel="noopener noreferrer" class="small">Google Meet</a></div>` : ''}
                    </td>
                    <td>${rem} / ${esc(s.maxStudents)}</td>
                    <td>
                      ${mine
                        ? `<button class="btn btn-sm btn-outline-danger gen-cancel-book" data-slot="${esc(s.id)}">Cancelar</button>`
                        : rem === 0
                          ? '<span class="text-muted">Lotado</span>'
                          : `<button class="btn btn-sm btn-primary gen-book-slot" data-slot="${esc(s.id)}">Agendar</button>`
                      }
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (activeTab === 'doubts') {
      bodyHtml = `
        <div class="gen-ext-card">
          <h5>Enviar Nova Dúvida</h5>
          <form id="gen-form-ticket">
            <div class="mb-2">
              <input type="text" name="subject" class="form-control" placeholder="Assunto da dúvida" required>
            </div>
            <div class="mb-2">
              <textarea name="description" class="form-control" rows="2" placeholder="Descreva sua dúvida..." required></textarea>
            </div>
            <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <label class="mb-0">
                <input type="checkbox" name="isAnonymous" value="1"> Enviar como <strong>Anônimo</strong>
              </label>
              <button type="submit" class="btn btn-primary">Publicar Dúvida</button>
            </div>
          </form>
        </div>
        ${state.tickets.map((t) => {
          const authorDisplay = t.isAnonymous ? 'Estudante Anônimo' : esc(t.author);
          const st = statusLabels[t.status] || { text: esc(t.status), cls: 'bg-light border' };
          return `
          <div class="gen-ext-card">
            <div class="d-flex justify-content-between align-items-start">
              <strong>${esc(t.subject)}</strong>
              <span class="gen-ext-badge ${st.cls}">${st.text}</span>
            </div>
            <div class="small text-muted mb-2">Por: ${authorDisplay} &bull; ${esc(t.createdAt || '')}</div>
            <p class="mb-2">${esc(t.description)}</p>
            ${(t.messages || []).length > 0 ? `
              <div class="p-2 mb-2 bg-light border-left">
                ${t.messages.map((m) => `<div><strong>${esc(m.author)}</strong> <span class="badge badge-light border">${esc(roleLabels[m.role] || m.role)}</span>: ${esc(m.text)}</div>`).join('')}
              </div>` : ''}
            ${isStaffRole() ? `
              <form class="gen-form-reply mb-2" data-ticket="${esc(t.id)}" style="display:flex; width:100%; gap:0.5rem;">
                <input type="text" name="message" class="form-control form-control-sm" style="flex:1;" placeholder="Escreva a resposta técnica..." required>
                <button type="submit" class="btn btn-sm btn-outline-primary">Responder</button>
              </form>
              <div class="d-flex gap-2 flex-wrap">
                ${activeRole === 'monitor' && t.status !== 'escalated' && t.status !== 'resolved' ? `<button class="btn btn-sm btn-warning gen-escalate-ticket" data-ticket="${esc(t.id)}">Pedir Apoio ao Professor (Escalar)</button>` : ''}
                ${t.status !== 'resolved' ? `<button class="btn btn-sm btn-success gen-resolve-ticket" data-ticket="${esc(t.id)}">Marcar como Resolvida</button>` : ''}
              </div>` : ''}
          </div>`;
        }).join('')}`;
    } else if (activeTab === 'attendance' && isStaffRole()) {
      const activeBookings = state.bookings.filter((b) => b.status === 'booked');
      bodyHtml = `
        <div class="gen-ext-card">
          <h5>Chamada &amp; Presença</h5>
          ${activeBookings.length === 0
            ? '<p class="text-muted mb-0">Nenhum aluno agendado ainda.</p>'
            : `<table class="table table-sm mb-0">
                <thead><tr><th>Estudante</th><th>Sessão</th><th>Status</th><th>Ação</th></tr></thead>
                <tbody>
                  ${activeBookings.map((b) => {
                    const slot = state.slots.find((s) => s.id === b.slotId) || {};
                    return `<tr>
                      <td>${esc(b.user)}</td>
                      <td>${esc(slot.title || '')}</td>
                      <td>${esc(b.attendance || 'pending')}</td>
                      <td>
                        <button class="btn btn-sm btn-success gen-att-btn" data-booking="${esc(b.id)}" data-att="present">Presente</button>
                        <button class="btn btn-sm btn-danger gen-att-btn" data-booking="${esc(b.id)}" data-att="absent">Falta</button>
                      </td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>`}
        </div>`;
    } else if (activeTab === 'monitors' && activeRole === 'teacher') {
      bodyHtml = `
        <div class="gen-ext-card">
          <h5>Designar Novo Monitor</h5>
          <form id="gen-form-monitor" class="row g-2">
            <div class="col-md-5 mb-2"><input type="text" name="name" class="form-control" placeholder="Nome do aluno" required></div>
            <div class="col-md-4 mb-2"><input type="email" name="email" class="form-control" placeholder="E-mail institucional" required></div>
            <div class="col-md-3 mb-2"><button type="submit" class="btn btn-primary w-100">Adicionar Monitor</button></div>
          </form>
        </div>
        <div class="gen-ext-card">
          <h5>Monitores Vinculados</h5>
          <ul class="list-group list-group-flush">
            ${state.monitors.map((m) => `
              <li class="list-group-item d-flex justify-content-between align-items-center px-0">
                <span>${esc(m.name)} (${esc(m.email)})</span>
                <button class="btn btn-sm btn-outline-secondary gen-toggle-mon" data-mon="${esc(m.id)}">${m.active ? 'Desativar' : 'Ativar'}</button>
              </li>`).join('')}
          </ul>
        </div>`;
    } else if (activeTab === 'faq') {
      bodyHtml = `
        ${isStaffRole() ? `
        <div class="gen-ext-card">
          <h5>Adicionar Dúvida Frequente (FAQ) / Aviso</h5>
          <form id="gen-form-faq">
            <div class="mb-2">
              <input type="text" name="question" class="form-control" placeholder="Pergunta ou título do aviso" required>
            </div>
            <div class="mb-2">
              <textarea name="answer" class="form-control" rows="2" placeholder="Resposta ou orientação..." required></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Publicar no FAQ</button>
          </form>
        </div>` : ''}
        <div class="gen-ext-card">
          <h5>Perguntas Frequentes</h5>
          ${state.faqs.map((f) => `<div class="mb-2 pb-2 border-bottom"><strong>${esc(f.question)}</strong><div class="text-muted">${esc(f.answer)}</div></div>`).join('')}
        </div>`;
    } else if (activeTab === 'personalize') {
      bodyHtml = `
        <div class="gen-ext-card">
          <h5>Personalização Visual do Moodle (por Aluno)</h5>
          <p class="text-muted">Escolha um tema visual aplicado instantaneamente no seu navegador sem alterar o Moodle da instituição:</p>
          <div class="d-flex flex-wrap gap-2">
            ${Object.entries(THEMES).map(([k, t]) => `
              <button class="btn ${activeTheme === k ? 'btn-primary' : 'btn-outline-secondary'} gen-theme-pick" data-theme="${esc(k)}">
                ${esc(t.label)}
              </button>`).join('')}
          </div>
        </div>`;
    }

    root.innerHTML = `
      <div class="gen-ext-header">
        <div>
          <h4 class="mb-1">Monitoria Online — ${esc(courseTitle)}</h4>
          <span class="gen-ext-badge bg-primary text-white">Perfil: ${roleLabels[activeRole]}</span>
          <span class="gen-ext-badge ${syncMode === 'firebase' ? 'bg-success text-white' : 'bg-secondary text-white'}">
            ${syncMode === 'firebase' ? 'Firebase Conectado' : 'Modo Local (Extensão)'}
          </span>
          <span class="gen-ext-badge ${courseEnabled ? 'bg-info text-white' : 'bg-warning text-dark'}">
            ${courseEnabled ? 'Monitoria Ativa' : 'Monitoria Desativada'}
          </span>
        </div>
        <div class="d-flex gap-2 align-items-center">
          ${activeRole === 'teacher' ? `
            <button id="gen-toggle-course" class="btn btn-sm ${courseEnabled ? 'btn-outline-danger' : 'btn-success'}">
              ${courseEnabled ? 'Desativar na Disciplina' : 'Ativar na Disciplina'}
            </button>` : ''}
          <button id="gen-back-course" class="btn btn-sm btn-outline-secondary">Voltar ao Curso</button>
        </div>
      </div>
      <div class="gen-ext-tabs">
        ${tabs.map((t) => `<button class="gen-ext-tab-btn ${activeTab === t.id ? 'active' : ''}" data-tab="${esc(t.id)}">${esc(t.label)}</button>`).join('')}
      </div>
      ${bodyHtml}
      <div class="gen-ext-footer">Desenvolvido com excelência por NextCodeGen &lt;/&gt;</div>
    `;

    bindEvents(root, courseId, userName);
  }

  function bindEvents(root, courseId, userName) {
    root.querySelector('#gen-back-course')?.addEventListener('click', closeMonitoriaWorkspace);

    root.querySelector('#gen-toggle-course')?.addEventListener('click', async () => {
      appState.enabled = !isCourseMonitoringEnabled();
      await saveCourseState(courseId);
      renderWorkspace(root, courseId);
    });

    root.querySelectorAll('.gen-ext-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-tab');
        renderWorkspace(root, courseId);
      });
    });

    root.querySelectorAll('.gen-theme-pick').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const theme = btn.getAttribute('data-theme');
        applyTheme(theme);
        await chrome.storage.sync.set({ moodleTheme: theme });
        renderWorkspace(root, courseId);
      });
    });

    root.querySelector('#gen-form-slot')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      appState.slots.push({
        id: 'slot-' + Date.now(),
        title: fd.get('title'),
        monitor: userName,
        modality: fd.get('modality'),
        location: fd.get('location'),
        meetUrl: fd.get('meetUrl'),
        startTime: fd.get('startTime'),
        maxStudents: Number(fd.get('maxStudents')) || 10,
        status: 'open'
      });
      await saveCourseState(courseId);
      renderWorkspace(root, courseId);
    });

    root.querySelectorAll('.gen-book-slot').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slotId = btn.getAttribute('data-slot');
        appState.bookings.push({
          id: 'bk-' + Date.now(),
          slotId,
          user: userName,
          status: 'booked',
          attendance: 'pending'
        });
        await saveCourseState(courseId);
        renderWorkspace(root, courseId);
      });
    });

    root.querySelectorAll('.gen-cancel-book').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slotId = btn.getAttribute('data-slot');
        appState.bookings = appState.bookings.filter((b) => !(b.slotId === slotId && b.user === userName));
        await saveCourseState(courseId);
        renderWorkspace(root, courseId);
      });
    });

    root.querySelector('#gen-form-ticket')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      appState.tickets.unshift({
        id: 't-' + Date.now(),
        subject: fd.get('subject'),
        description: fd.get('description'),
        author: userName,
        isAnonymous: fd.get('isAnonymous') === '1',
        status: 'open',
        createdAt: new Date().toLocaleString('pt-BR'),
        messages: []
      });
      await saveCourseState(courseId);
      renderWorkspace(root, courseId);
    });

    root.querySelectorAll('.gen-form-reply').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const tid = form.getAttribute('data-ticket');
        const msg = new FormData(form).get('message');
        const ticket = appState.tickets.find((t) => t.id === tid);
        if (ticket) {
          ticket.messages = ticket.messages || [];
          ticket.messages.push({ author: userName, role: activeRole, text: msg });
          if (isStaffRole() && ticket.status !== 'resolved') ticket.status = 'answered';
          await saveCourseState(courseId);
          renderWorkspace(root, courseId);
        }
      });
    });

    root.querySelectorAll('.gen-escalate-ticket').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ticket = appState.tickets.find((t) => t.id === btn.getAttribute('data-ticket'));
        if (ticket) {
          ticket.status = 'escalated';
          await saveCourseState(courseId);
          renderWorkspace(root, courseId);
        }
      });
    });

    root.querySelectorAll('.gen-resolve-ticket').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ticket = appState.tickets.find((t) => t.id === btn.getAttribute('data-ticket'));
        if (ticket) {
          ticket.status = 'resolved';
          await saveCourseState(courseId);
          renderWorkspace(root, courseId);
        }
      });
    });

    root.querySelectorAll('.gen-att-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bk = appState.bookings.find((b) => b.id === btn.getAttribute('data-booking'));
        if (bk) {
          bk.attendance = btn.getAttribute('data-att');
          await saveCourseState(courseId);
          renderWorkspace(root, courseId);
        }
      });
    });

    root.querySelector('#gen-form-monitor')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      appState.monitors.push({
        id: 'mon-' + Date.now(),
        name: fd.get('name'),
        email: fd.get('email'),
        active: true
      });
      await saveCourseState(courseId);
      renderWorkspace(root, courseId);
    });

    root.querySelector('#gen-form-faq')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      appState.faqs.unshift({
        id: 'faq-' + Date.now(),
        question: fd.get('question'),
        answer: fd.get('answer'),
        pinned: true
      });
      await saveCourseState(courseId);
      renderWorkspace(root, courseId);
    });

    root.querySelectorAll('.gen-toggle-mon').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mon = appState.monitors.find((m) => m.id === btn.getAttribute('data-mon'));
        if (mon) {
          mon.active = !mon.active;
          await saveCourseState(courseId);
          renderWorkspace(root, courseId);
        }
      });
    });
  }

  async function init() {
    const prefs = await chrome.storage.sync.get(['moodleTheme', 'customUserName']);
    if (prefs.moodleTheme) applyTheme(prefs.moodleTheme);
    if (prefs.customUserName) customUserName = prefs.customUserName;

    const courseId = getCourseId();
    if (courseId) {
      detectedUserEmail = await fetchCurrentMoodleEmail();
      await loadCourseState(courseId);
      activeRole = resolveEffectiveRole();
      await chrome.storage.local.set({ detectedRole: activeRole, detectedEmail: detectedUserEmail });
      syncCourseEntryPoint(courseId);
    }

    chrome.storage.onChanged.addListener((changes) => {
      if (changes.moodleTheme) applyTheme(changes.moodleTheme.newValue);
      if (changes.customUserName) customUserName = changes.customUserName.newValue || '';
    });
  }

  init();
})();
