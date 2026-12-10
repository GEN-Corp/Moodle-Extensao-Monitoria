document.addEventListener('DOMContentLoaded', async () => {
  const roleSpan = document.getElementById('detectedRole');
  const emailSpan = document.getElementById('detectedEmail');
  const themeEl = document.getElementById('moodleTheme');
  const nameEl = document.getElementById('customUserName');
  const dbEl = document.getElementById('firebaseDbUrl');
  const statusEl = document.getElementById('status');

  const roleLabels = { student: 'Estudante', monitor: 'Monitor (E-mail verificado)', teacher: 'Professor (Moodle)' };
  const localData = await chrome.storage.local.get(['detectedRole', 'detectedEmail']);
  roleSpan.textContent = roleLabels[localData.detectedRole] || 'Estudante (padrão)';
  emailSpan.textContent = localData.detectedEmail ? `E-mail: ${localData.detectedEmail}` : 'Abra uma disciplina no Moodle para validar.';

  const data = await chrome.storage.sync.get(['moodleTheme', 'customUserName', 'firebaseDbUrl']);
  if (data.moodleTheme) themeEl.value = data.moodleTheme;
  if (data.customUserName) nameEl.value = data.customUserName;
  if (data.firebaseDbUrl) dbEl.value = data.firebaseDbUrl;

  document.getElementById('saveBtn').addEventListener('click', async () => {
    await chrome.storage.sync.set({
      moodleTheme: themeEl.value,
      customUserName: nameEl.value.trim(),
      firebaseDbUrl: dbEl.value.trim()
    });
    statusEl.textContent = 'Configurações salvas!';
    setTimeout(() => { statusEl.textContent = ''; }, 3000);
  });
});
