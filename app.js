const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const ROMANS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'];
const DEGREE_NAMES = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH'];
const SCALE_INTERVALS = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const VOICINGS = [
  { label: 'ROOT · 3RD · 5TH', short: '1 — 3 — 5', order: [0, 1, 2] },
  { label: 'ROOT · 5TH · 3RD', short: '1 — 5 — 3', order: [0, 2, 1] },
  { label: '3RD · ROOT · 5TH', short: '3 — 1 — 5', order: [1, 0, 2] },
  { label: '3RD · 5TH · ROOT', short: '3 — 5 — 1', order: [1, 2, 0] },
  { label: '5TH · ROOT · 3RD', short: '5 — 1 — 3', order: [2, 0, 1] },
  { label: '5TH · 3RD · ROOT', short: '5 — 3 — 1', order: [2, 1, 0] },
];

const state = { root: 2, scale: 'major', degree: 0, voicing: 0, mode: 'all' };
let audioContext;

const $ = (id) => document.getElementById(id);
const keyPicker = $('keyPicker');
const degreePicker = $('degreePicker');
const voicingPicker = $('voicingPicker');
const HOVER_PREVIEW_DELAY = 200;

function noteAt(index) { return NOTE_NAMES[(index + 120) % 12]; }
function currentScale() { return SCALE_INTERVALS[state.scale].map(interval => state.root + interval); }
function currentChord(degree = state.degree, voicing = state.voicing) {
  const scale = currentScale();
  const base = [scale[degree % 7], scale[(degree + 2) % 7], scale[(degree + 4) % 7]];
  const order = VOICINGS[voicing].order;
  const ordered = order.map(index => base[index]);
  const rootPosition = order.indexOf(0);
  const ascending = Array(ordered.length);

  // コードのrootは常に4オクターブに固定する。
  // 例えばDなら、どのvoicingでもD4（MIDI 62）が同じ高さになる。
  ascending[rootPosition] = 60 + (ordered[rootPosition] % 12);

  // rootより前の音は、rootを越えない範囲で一番近い高さに置く。
  for (let index = rootPosition - 1; index >= 0; index -= 1) {
    let note = 60 + (ordered[index] % 12);
    while (note >= ascending[index + 1]) note -= 12;
    ascending[index] = note;
  }

  // rootより後の音は、rootを越える範囲で一番近い高さに置く。
  for (let index = rootPosition + 1; index < ordered.length; index += 1) {
    let note = 60 + (ordered[index] % 12);
    while (note <= ascending[index - 1]) note += 12;
    ascending[index] = note;
  }

  return ascending;
}
function chordSuffix() {
  const qualities = state.scale === 'major'
    ? ['', 'm', 'm', '', '', 'm', 'dim']
    : ['m', 'dim', '', 'm', 'm', '', ''];
  return qualities[state.degree];
}

function renderKeyPicker() {
  keyPicker.innerHTML = NOTE_NAMES.map((note, index) => `<button class="key-button ${index === state.root ? 'is-active' : ''}" data-root="${index}">${note}</button>`).join('');
  keyPicker.querySelectorAll('button').forEach(button => button.addEventListener('click', () => { state.root = Number(button.dataset.root); render(); }));
}
function bindHoverPreview(button, callback) {
  let timer;
  button.addEventListener('mouseenter', () => {
    timer = window.setTimeout(callback, HOVER_PREVIEW_DELAY);
  });
  button.addEventListener('mouseleave', () => {
    window.clearTimeout(timer);
  });
}
function renderDegreePicker() {
  const scaleNotes = currentScale();
  degreePicker.innerHTML = ROMANS.map((roman, index) => `<button class="degree-button ${index === state.degree ? 'is-active' : ''}" data-degree="${index}" aria-label="${index + 1}度 ${noteAt(scaleNotes[index])}"><span class="degree-note">${noteAt(scaleNotes[index])}</span><span class="degree-roman">${roman}</span></button>`).join('');
  degreePicker.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => { state.degree = Number(button.dataset.degree); render(); });
    bindHoverPreview(button, () => previewChord(Number(button.dataset.degree), state.voicing));
  });
}
function renderVoicingPicker() {
  voicingPicker.innerHTML = VOICINGS.map((voicing, index) => `<button class="voicing-button ${index === state.voicing ? 'is-active' : ''}" data-voicing="${index}"><span>${voicing.label}</span><span class="num">0${index + 1}</span></button>`).join('');
  voicingPicker.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => { state.voicing = Number(button.dataset.voicing); render(); });
    bindHoverPreview(button, () => previewChord(state.degree, Number(button.dataset.voicing)));
  });
}

function renderKeyboard(notes) {
  const whiteNotes = [0, 2, 4, 5, 7, 9, 11];
  const selected = new Set(notes.map(note => note % 12));
  const whites = whiteNotes.map(note => `<button class="white-key ${selected.has(note) ? 'is-selected' : ''}" data-note="${note}">${noteAt(note)}</button>`).join('');
  const blackPositions = [{ note: 1, left: 10.7 }, { note: 3, left: 25 }, { note: 6, left: 53.5 }, { note: 8, left: 67.8 }, { note: 10, left: 82.1 }];
  const blacks = blackPositions.map(({ note, left }) => `<button class="black-key ${selected.has(note) ? 'is-selected' : ''}" style="left:${left}%" data-note="${note}">${noteAt(note)}</button>`).join('');
  $('keyboard').innerHTML = whites + blacks;
  $('keyboard').querySelectorAll('button').forEach(button => button.addEventListener('click', () => playNotes([Number(button.dataset.note) + 60], 0.7)));
}
function render() {
  const chord = currentChord();
  const rootName = noteAt(state.root);
  $('scaleName').textContent = `${rootName} ${state.scale.toUpperCase()}`;
  $('degreeRoman').textContent = ROMANS[state.degree];
  $('degreeCaption').textContent = `${DEGREE_NAMES[state.degree]} DEGREE`;
  $('chordName').textContent = noteAt(currentScale()[state.degree] % 12) + chordSuffix();
  $('voicingLabel').textContent = VOICINGS[state.voicing].label;
  $('chordFormula').textContent = VOICINGS[state.voicing].short;
  $('noteRow').innerHTML = chord.map((note, index) => `<button class="note-pill ${index === 0 ? 'active-note' : ''}" data-frequency="${note}">${noteAt(note % 12)}</button>${index < chord.length - 1 ? '<span class="note-separator">＋</span>' : ''}`).join('');
  $('noteRow').querySelectorAll('.note-pill').forEach(button => button.addEventListener('click', () => playNotes([Number(button.dataset.frequency)], 0.7)));
  renderKeyPicker(); renderDegreePicker(); renderVoicingPicker(); renderKeyboard(chord);
}

function ensureAudio() { audioContext ||= new (window.AudioContext || window.webkitAudioContext)(); return audioContext; }
async function playNotes(midiNotes, duration = 1.3, stagger = 0) {
  const context = ensureAudio();
  try {
    if (context.state === 'suspended') await context.resume();
  } catch (error) {
    return;
  }
  midiNotes.forEach((midi, index) => {
    const start = context.currentTime + index * stagger;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle'; oscillator.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(0.18, start + 0.025); gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(context.destination); oscillator.start(start); oscillator.stop(start + duration + 0.03);
  });
}
function previewChord(degree, voicing) {
  playNotes(currentChord(degree, voicing), 1.45, state.mode === 'arp' ? .16 : 0);
}
function previewScale(scale) {
  const notes = [...SCALE_INTERVALS[scale], 12].map(interval => 60 + state.root + interval);
  playNotes(notes, .52, .14);
}
function playSelectedChord() {
  playNotes(currentChord(), state.mode === 'arp' ? 1.05 : 2.4, state.mode === 'arp' ? .18 : 0);
}
$('playChord').addEventListener('click', playSelectedChord);
$('modeToggle').addEventListener('click', () => {
  state.mode = state.mode === 'all' ? 'arp' : 'all';
  $('modeToggle').classList.toggle('is-arp', state.mode === 'arp');
  $('modeToggle').setAttribute('aria-checked', state.mode === 'arp');
});
document.querySelectorAll('.scale-button').forEach(button => {
  button.addEventListener('click', () => { state.scale = button.dataset.scale; document.querySelectorAll('.scale-button').forEach(item => item.classList.toggle('is-active', item === button)); render(); });
  bindHoverPreview(button, () => previewScale(button.dataset.scale));
});
// ホバー試聴を最初のクリックなしで始められるよう、先に音声コンテキストを準備する。
// ブラウザが一時停止した場合も、ホバー時のplayNotes内でresumeを再試行する。
try { ensureAudio(); } catch (error) { /* Audio API非対応環境ではクリック時に再試行 */ }
render();
