document.addEventListener('DOMContentLoaded', async () => {
  const roleEl = document.getElementById('activeRole');
  const themeEl = document.getElementById('moodleTheme');
  const nameEl = document.getElementById('customUserName');
  const dbEl = document.getElementById('firebaseDbUrl');
  const statusEl = document.getElementById('status');

  const data = await chrome.storage.sync.get(['activeRole', 'moodleTheme', 'customUserName', 'firebaseDbUrl']);
  if (data.activeRole) roleEl.value = data.activeRole;
  if (data.moodleTheme) themeEl.value = data.moodleTheme;
  if (data.customUserName) nameEl.value = data.customUserName;
  if (data.firebaseDbUrl) dbEl.value = data.firebaseDbUrl;

  document.getElementById('saveBtn').addEventListener('click', async () => {
    await chrome.storage.sync.set({
      activeRole: roleEl.value,
      moodleTheme: themeEl.value,
      customUserName: nameEl.value.trim(),
      firebaseDbUrl: dbEl.value.trim()
    });
    statusEl.textContent = 'Configurações salvas! Recarregue a aba do Moodle se necessário.';
    setTimeout(() => { statusEl.textContent = ''; }, 3000);
  });
});
