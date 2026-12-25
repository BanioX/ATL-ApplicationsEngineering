import * as api from './api.js';
import { askForCode, openCreateForm, openEditForm, openProblemForm } from './dialogs.js';
import { h } from './dom.js';
import { formatDateTime, formatVersion } from './format.js';
import { renderIssue, renderMessage, renderVersions } from './issue.js';
import { renderList } from './list.js';

const REFRESH_MS = 15_000;
const SEARCH_DELAY_MS = 200;
const TOAST_MS = 5_000;

const elements = {
  list: document.querySelector('#list'),
  issue: document.querySelector('#issue'),
  search: document.querySelector('#search'),
  status: document.querySelector('#status'),
  toast: document.querySelector('#toast'),
  hits: document.querySelector('#hits'),
};

let state = { process: null, issues: [], selectedId: null };
const update = (patch) => { state = { ...state, ...patch }; };

const idFromHash = () => (/^#\d+$/.test(location.hash) ? Number(location.hash.slice(1)) : null);
const searchText = () => elements.search.value.trim();

let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  toastTimer = setTimeout(() => { elements.toast.hidden = true; }, TOAST_MS);
}

/** Speichert eine Änderung. Gilt der Schreibcode nicht mehr, fragt sie nach dem neuen. */
async function save(method, path, body) {
  try {
    return await api.write(method, path, body);
  } catch (error) {
    if (error.status !== 401) throw error;
    api.clearCode();
    if (!(await askForCode())) throw error;
    return save(method, path, body);
  }
}

/** Fragt beim ersten Mal nach dem Schreibcode und führt dann die Aktion aus. */
async function withCode(action) {
  if (api.getCode() === '' && !(await askForCode())) return;
  try {
    await action();
  } catch (error) {
    toast(error.message);
  }
}

async function showList() {
  const search = searchText();
  const issues = await api.readIssues(search);
  if (search !== searchText()) return;
  const labels = new Map(state.process.steps.map((step) => [step.id, step.label]));
  update({ issues: issues.map((issue) => ({ ...issue, stepLabel: labels.get(issue.step) })) });
  renderList(elements.list, { issues: state.issues, search, selectedId: state.selectedId, onReport: report });
  const hits = search === '' ? '' : `${issues.length} Treffer`;
  if (elements.hits.textContent !== hits) elements.hits.textContent = hits;
}

function drawIssue(issue) {
  document.title = `${issue.title} – Mainstay`;
  renderIssue(elements.issue, { issue, process: state.process, actions: actionsFor(issue) });
}

async function drawVersions() {
  const deployments = await api.readDeployments();
  if (state.selectedId !== null) return;
  document.title = 'Mainstay';
  renderVersions(elements.issue, deployments);
}

async function showIssue() {
  const id = state.selectedId;
  if (id === null) {
    await drawVersions();
    return;
  }
  try {
    const issue = await api.readIssue(id);
    if (state.selectedId === id) drawIssue(issue);
  } catch (error) {
    if (error.status !== 404) throw error;
    renderMessage(elements.issue, error.message);
  }
}

async function showStatus() {
  const health = await api.readHealth();
  const isHealthy = health?.status === 'ok';
  const parts = health === null
    ? [h('span', {}, 'Die App ist gerade nicht erreichbar.')]
    : [
      h('span', {}, isHealthy ? 'Datenbank verbunden' : 'Datenbank nicht erreichbar'),
      h('span', {}, `Version ${formatVersion(health)}`),
      h('span', {}, `Läuft seit ${formatDateTime(health.startedAt)}`),
    ];
  if (elements.status.textContent === parts.map((part) => part.textContent).join('')) return;
  elements.status.className = isHealthy ? 'status' : 'status status-bad';
  elements.status.replaceChildren(...parts);
}

async function refresh() {
  try {
    await Promise.all([showList(), showIssue(), showStatus()]);
  } catch (error) {
    await showStatus();
    if (state.issues.length === 0) renderMessage(elements.issue, error.message);
  }
}

/** Die Änderung ist gespeichert. Scheitert nur das Auffrischen, darf das nicht wie ein Fehler beim Speichern aussehen. */
async function afterWrite(issue) {
  if (state.selectedId === issue.id) drawIssue(issue);
  await refresh();
}

function report(title = '') {
  withCode(() => openCreateForm(title.slice(0, 120), async (values) => {
    const issue = await save('POST', '/api/issues', values);
    elements.search.value = '';
    location.hash = String(issue.id);
  }));
}

function actionsFor(issue) {
  const path = `/api/issues/${issue.id}`;
  const sendFeedback = async (feedback) => {
    const updated = await save('POST', `${path}/feedback`, { ...feedback, guideVersion: issue.guideVersion });
    await afterWrite(updated);
    toast('Danke, die Rückmeldung ist gespeichert.');
  };
  return {
    onCopy: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        toast('Der Satz ist kopiert.');
      } catch {
        toast('Kopieren ist hier nicht möglich. Bitte markiere den Satz von Hand.');
      }
    },
    onEdit: () => withCode(() => openEditForm(issue, async (values) => {
      await afterWrite(await save('PATCH', path, { ...values, updatedAt: issue.updatedAt }));
    })),
    onMove: (step) => withCode(async () => {
      await afterWrite(await save('POST', `${path}/step`, { step }));
    }),
    onFeedback: (helped) => withCode(async () => {
      if (helped) await sendFeedback({ helped });
      else await openProblemForm(({ note }) => sendFeedback({ helped, note }));
    }),
  };
}

function select() {
  update({ selectedId: idFromHash() });
  document.body.classList.toggle('has-issue', state.selectedId !== null);
  refresh().then(() => { if (state.selectedId !== null) elements.issue.focus({ preventScroll: true }); });
  window.scrollTo({ top: 0 });
}

function listen() {
  let searchTimer;
  elements.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const search = searchText();
      history.replaceState(null, '', `${search ? `?q=${encodeURIComponent(search)}` : location.pathname}${location.hash}`);
      showList().catch((error) => toast(error.message));
    }, SEARCH_DELAY_MS);
  });
  document.querySelector('#search-form').addEventListener('submit', (event) => event.preventDefault());
  document.querySelector('#report').addEventListener('click', () => report());
  window.addEventListener('hashchange', select);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
}

async function start() {
  elements.search.value = new URLSearchParams(location.search).get('q') ?? '';
  try {
    update({ process: await api.readProcess() });
  } catch (error) {
    renderMessage(elements.issue, error.message);
    setTimeout(start, REFRESH_MS);
    return;
  }
  listen();
  select();
}

start();
