'use strict';

const $ = (id) => document.getElementById(id);
const transcript = $('transcript');
const question = $('question');
const send = $('send');
const artifact = $('artifact');
let session = crypto.randomUUID();
let settings;
let asking = false;
let hotelDatasets;
let previewUrl;
const audioUrls = [];

const statuses = {
  answer: 'Museum guide', blocked: 'Please rephrase', out_of_scope: 'Outside the collection',
  insufficient: 'Evidence unavailable', clarify: 'More detail needed', greeting: 'Museum guide',
  unavailable: 'Guide unavailable',
};

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function api(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function addTurn(label, text, style, language) {
  const turn = element('article', undefined, `turn ${style}`);
  const message = element('p', text);
  if (language) message.lang = language;
  message.dir = 'auto';
  turn.append(element('span', label, 'turn-label'), message);
  transcript.append(turn);
  transcript.scrollTop = transcript.scrollHeight;
  return turn;
}

function renderSources(turn, citations) {
  if (!citations.length) return;
  const details = element('details');
  const list = element('ul');
  details.append(element('summary', `View evidence (${citations.length})`), list);
  for (const record of citations) {
    const item = element('li', record.title);
    if (record.quote) item.append(element('blockquote', record.quote));
    for (const url of record.sources.slice(0, 3)) {
      try {
        const source = new URL(url);
        if (!['http:', 'https:'].includes(source.protocol)) continue;
        const link = element('a', source.hostname);
        link.href = source.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        item.append(' ', link);
      } catch {
        // An invalid address has no usable link.
      }
    }
    list.append(item);
  }
  turn.append(details);
}

function localVoice(reply) {
  if (!window.speechSynthesis) return false;
  const voice = speechSynthesis.getVoices().find((item) => item.localService && item.lang.toLowerCase().startsWith(reply.language));
  if (!voice) return false;
  const speech = new SpeechSynthesisUtterance(reply.text);
  speech.voice = voice;
  speech.lang = voice.lang;
  speechSynthesis.cancel();
  speechSynthesis.speak(speech);
  return true;
}

function renderAudio(turn, reply) {
  if (reply.status !== 'answer') return;
  const play = element('button', 'Play answer', 'play');
  play.type = 'button';
  const message = element('p', '', 'voice-message');
  message.setAttribute('role', 'status');
  play.addEventListener('click', async () => {
    play.disabled = true;
    message.textContent = '';
    try {
      if (reply.answer_id) {
        const result = await fetch(`/api/speech/${encodeURIComponent(reply.answer_id)}`);
        if (result.ok) {
          const audio = element('audio');
          audio.controls = true;
          const url = URL.createObjectURL(await result.blob());
          audioUrls.push(url);
          audio.src = url;
          turn.insertBefore(audio, message);
          play.remove();
          try { await audio.play(); } catch { message.textContent = 'Press Play on the audio player.'; }
          return;
        }
      }
      if (!localVoice(reply)) message.textContent = 'This device has no installed voice for this language.';
    } catch {
      if (!localVoice(reply)) message.textContent = 'Audio playback is unavailable.';
    } finally {
      play.disabled = false;
      transcript.scrollTop = transcript.scrollHeight;
    }
  });
  turn.append(play, message);
}

$('ask-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = question.value.trim();
  if (!text || asking || !settings) return;
  const activeSession = session;
  const artifactId = artifact.value || null;
  asking = true;
  send.disabled = true;
  send.textContent = 'Checking…';
  $('welcome').hidden = true;
  const prompted = addTurn('You', 'Checking question…', 'visitor');
  question.value = '';
  try {
    const reply = await api('/api/ask', { session: activeSession, question: text, artifact_id: artifactId });
    if (activeSession !== session) return;
    prompted.querySelector('p').textContent = reply.status === 'blocked' ? 'Question withheld' : text;
    const turn = addTurn(statuses[reply.status] || 'Museum guide', reply.text,
      ['blocked', 'out_of_scope', 'insufficient'].includes(reply.status) ? 'refusal' : '', reply.language);
    renderSources(turn, reply.citations);
    renderAudio(turn, reply);
    transcript.scrollTop = transcript.scrollHeight;
  } catch (error) {
    if (activeSession !== session) return;
    prompted.remove();
    addTurn('Guide unavailable', error.message, 'refusal');
  } finally {
    asking = false;
    send.disabled = false;
    send.replaceChildren('Ask ', element('span', '↑'));
    question.focus();
  }
});

function clearChat() {
  session = crypto.randomUUID();
  for (const node of transcript.querySelectorAll('.turn')) node.remove();
  for (const url of audioUrls.splice(0)) URL.revokeObjectURL(url);
  if (window.speechSynthesis) speechSynthesis.cancel();
  $('welcome').hidden = false;
}

$('clear-chat').addEventListener('click', clearChat);
artifact.addEventListener('change', clearChat);
for (const button of document.querySelectorAll('[data-question]')) {
  button.addEventListener('click', () => {
    question.value = button.dataset.question;
    question.focus();
  });
}

async function showHotels(refresh = false) {
  const button = $('refresh-hotels');
  if (button.disabled || (!refresh && hotelDatasets)) return;
  button.disabled = true;
  $('hotel-description').textContent = 'Checking for hotel data…';
  const picker = $('hotel-dataset');
  const selected = hotelDatasets?.[Number(picker.value)]?.source;
  try {
    const { datasets } = await api('/api/hotels');
    hotelDatasets = datasets;
    picker.replaceChildren();
    for (const [index, dataset] of datasets.entries()) picker.add(new Option(dataset.source, String(index)));
    $('hotel-picker').hidden = datasets.length < 2;
    if (!datasets.length) {
      $('hotel-heading').textContent = 'Waiting for a hotel dataset';
      $('hotel-description').textContent = 'Place a CSV in Data/hotels/ or configure a Databricks table, then refresh.';
      $('hotel-table').hidden = true;
      return;
    }
    picker.selectedIndex = Math.max(0, datasets.findIndex((dataset) => dataset.source === selected));
    renderHotel(datasets[picker.selectedIndex]);
  } catch (error) {
    $('hotel-description').textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

$('refresh-hotels').addEventListener('click', () => showHotels(true));
$('hotel-dataset').addEventListener('change', (event) => renderHotel(hotelDatasets[Number(event.target.value)]));

function renderHotel(dataset) {
  $('hotel-heading').textContent = dataset.source;
  $('hotel-description').textContent = `${dataset.total.toLocaleString()} records. Showing ${dataset.rows.length}.`;
  const container = $('hotel-table');
  container.replaceChildren();
  const columns = dataset.columns || Object.keys(dataset.rows[0] || {});
  container.hidden = columns.length === 0;
  if (!columns.length) return;
  const table = element('table');
  const head = table.createTHead().insertRow();
  for (const key of columns) {
    const header = element('th', key);
    header.scope = 'col';
    head.append(header);
  }
  const body = table.createTBody();
  for (const data of dataset.rows) {
    const row = body.insertRow();
    for (const name of columns) {
      const value = data[name];
      row.insertCell().textContent = value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : value;
    }
  }
  container.append(table);
}

for (const button of document.querySelectorAll('[data-panel]')) {
  button.addEventListener('click', () => {
    for (const tab of document.querySelectorAll('[data-panel]')) {
      const active = button === tab;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-pressed', String(active));
      $(`${tab.dataset.panel}-panel`).hidden = !active;
    }
    if (button.dataset.panel === 'hotels') showHotels();
  });
}

function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read the image'));
    reader.onload = () => resolve(reader.result.split(',', 2)[1]);
    reader.readAsDataURL(file);
  });
}

$('image').addEventListener('change', () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const file = $('image').files[0];
  const valid = file && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 3 * 1024 * 1024;
  $('preview').hidden = !valid;
  $('predict').disabled = !valid || !settings?.regressor;
  if (valid) {
    previewUrl = URL.createObjectURL(file);
    $('preview').src = previewUrl;
  }
  $('regression-status').textContent = file && !valid ? 'Choose a supported image up to 3 MiB.' :
    settings?.regressor ? 'Ready for prediction.' : 'Waiting for the regression endpoint.';
});

$('regressor-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('image');
  const file = input.files[0];
  const button = $('predict');
  if (!file || button.disabled) return;
  button.disabled = true;
  input.disabled = true;
  const status = $('regression-status');
  status.textContent = 'Generating prediction…';
  try {
    const { prediction } = await api('/api/regress', { image_base64: await fileData(file), mime_type: file.type });
    status.textContent = `Prediction ${new Intl.NumberFormat(undefined, { maximumSignificantDigits: 10 }).format(prediction)}`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
    input.disabled = false;
  }
});

async function start() {
  const indicator = $('connection');
  try {
    settings = await api('/api/status');
    for (const item of settings.artifacts) artifact.add(new Option(item.name, item.id));
    const cloud = settings.source === 'azure-databricks';
    indicator.lastElementChild.textContent = cloud ? 'Azure Databricks' : 'Local demo';
    $('data-status').textContent = cloud ? 'Unity Catalog' : 'Udjat snapshot';
    $('engine-status').textContent = settings.engine === 'hf' ? 'Model-backed RAG' : 'Record retrieval';
    $('voice-status').textContent = { hf: 'English and Arabic speech', system: 'System voices', browser: 'Browser voices' }[settings.speech_engine];
    $('azure-status').textContent = cloud ? 'Connected' : 'Awaiting workspace';
    for (const key of ['artifact', 'person', 'museum']) $(`${key}-count`).textContent = settings.report.rows[key];
    if (settings.regressor) $('regression-status').textContent = 'Choose a test image.';
    send.disabled = false;
  } catch {
    indicator.classList.add('error');
    indicator.lastElementChild.textContent = 'Connection unavailable';
  }
}

start();
