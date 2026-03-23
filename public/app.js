/**
 * Voice Scheduling Agent — Frontend Application
 * Handles speech recognition, speech synthesis, conversation management,
 * voice visualization, and calendar integration.
 */

// ========================================
// STATE
// ========================================
const state = {
  isListening: false,
  isSpeaking: false,
  isProcessing: false,
  isConversationActive: false,
  googleConnected: false,
  conversationHistory: [],
  extractedData: {
    name: null,
    date: null,
    time: null,
    duration_minutes: 60,
    title: null
  }
};

// ========================================
// DOM ELEMENTS
// ========================================
const $ = (sel) => document.querySelector(sel);
const micButton = $('#micButton');
const micIcon = $('#micIcon');
const stopIcon = $('#stopIcon');
const micPulse = $('#micPulse');
const statusText = $('#statusText');
const transcriptMessages = $('#transcriptMessages');
const transcriptContainer = $('#transcriptContainer');
const dataCard = $('#dataCard');
const successCard = $('#successCard');
const googleConnectBtn = $('#googleConnectBtn');
const googleBtnText = $('#googleBtnText');
const canvas = $('#visualizerCanvas');
const ctx = canvas.getContext('2d');

// ========================================
// SPEECH RECOGNITION
// ========================================
let recognition = null;

function initSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    setStatus('Speech recognition not supported. Use Chrome or Edge.', '');
    micButton.disabled = true;
    return false;
  }

  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = 'en-US';
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    state.isListening = true;
    updateMicUI();
    setStatus('Listening...', 'listening');
  };

  recognition.onresult = (event) => {
    let finalTranscript = '';
    let interimTranscript = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += transcript;
      } else {
        interimTranscript += transcript;
      }
    }

    if (finalTranscript) {
      handleUserSpeech(finalTranscript.trim());
    }
  };

  recognition.onerror = (event) => {
    console.error('Speech recognition error:', event.error);
    if (event.error === 'no-speech') {
      setStatus('No speech detected. Try again.', '');
    } else if (event.error === 'not-allowed') {
      setStatus('Microphone access denied. Please allow microphone.', '');
    }
    stopListening();
  };

  recognition.onend = () => {
    state.isListening = false;
    updateMicUI();
    // Auto-restart if conversation is active and we're not processing/speaking
    if (state.isConversationActive && !state.isProcessing && !state.isSpeaking) {
      // Small delay before restarting to avoid rapid restarts
      setTimeout(() => {
        if (state.isConversationActive && !state.isProcessing && !state.isSpeaking) {
          startListening();
        }
      }, 500);
    }
  };

  return true;
}

function startListening() {
  if (!recognition || state.isSpeaking || state.isProcessing) return;
  try {
    recognition.start();
  } catch (e) {
    // Already started
  }
}

function stopListening() {
  if (!recognition) return;
  try {
    recognition.stop();
  } catch (e) {
    // Already stopped
  }
  state.isListening = false;
  updateMicUI();
}

// ========================================
// SPEECH SYNTHESIS
// ========================================
const synth = window.speechSynthesis;

function speak(text) {
  return new Promise((resolve) => {
    if (!synth) {
      resolve();
      return;
    }

    // Cancel any ongoing speech
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    // Try to pick a nice voice
    const voices = synth.getVoices();
    const preferred = voices.find(v =>
      v.name.includes('Google') && v.lang.startsWith('en')
    ) || voices.find(v =>
      v.lang.startsWith('en') && v.name.includes('Female')
    ) || voices.find(v =>
      v.lang.startsWith('en')
    );

    if (preferred) utterance.voice = preferred;

    utterance.onstart = () => {
      state.isSpeaking = true;
      setStatus('Ava is speaking...', 'speaking');
    };

    utterance.onend = () => {
      state.isSpeaking = false;
      if (state.isConversationActive) {
        setStatus('Listening...', 'listening');
        startListening();
      } else {
        setStatus('Click the microphone to start', '');
      }
      resolve();
    };

    utterance.onerror = () => {
      state.isSpeaking = false;
      resolve();
    };

    synth.speak(utterance);
  });
}

// Load voices
if (synth) {
  synth.onvoiceschanged = () => synth.getVoices();
  synth.getVoices();
}

// ========================================
// CONVERSATION MANAGEMENT
// ========================================

async function startConversation() {
  state.isConversationActive = true;
  state.conversationHistory = [];
  state.extractedData = { name: null, date: null, time: null, duration_minutes: 60, title: null };

  // Clear UI
  transcriptMessages.innerHTML = '';
  dataCard.style.display = 'none';
  successCard.style.display = 'none';

  setStatus('Starting conversation...', 'processing');

  // Initiate with no user message — let AI greet first
  await sendToAgent(null);
}

function stopConversation() {
  state.isConversationActive = false;
  stopListening();
  synth.cancel();
  state.isSpeaking = false;
  state.isProcessing = false;
  setStatus('Click the microphone to start', '');
  updateMicUI();
}

async function handleUserSpeech(transcript) {
  stopListening();
  addMessage('user', transcript);
  state.conversationHistory.push({ role: 'user', content: transcript });
  await sendToAgent(transcript);
}

async function sendToAgent(message) {
  state.isProcessing = true;
  setStatus('Ava is thinking...', 'processing');
  addThinkingIndicator();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message,
        history: state.conversationHistory
      })
    });

    const data = await res.json();
    removeThinkingIndicator();

    if (!data.success) {
      addMessage('agent', 'Sorry, I encountered an error. Please try again.');
      state.isProcessing = false;
      setStatus('Error occurred. Try again.', '');
      return;
    }

    const response = data.response;

    // Update extracted data
    if (response.data) {
      updateExtractedData(response.data);
    }

    // Store agent message in history
    state.conversationHistory.push({
      role: 'assistant',
      content: data.raw
    });

    // Display and speak the message
    addMessage('agent', response.message);
    state.isProcessing = false;

    // Check if we should create event
    if (response.action === 'create_event') {
      await speak(response.message);
      await createCalendarEvent();
      return;
    }

    // Speak the response
    await speak(response.message);

  } catch (error) {
    console.error('Agent error:', error);
    removeThinkingIndicator();
    addMessage('agent', 'Sorry, I had trouble connecting. Please check your internet and try again.');
    state.isProcessing = false;
    setStatus('Connection error. Try again.', '');
  }
}

function updateExtractedData(data) {
  let changed = false;
  for (const key of ['name', 'date', 'time', 'title', 'duration_minutes']) {
    if (data[key] !== null && data[key] !== undefined) {
      state.extractedData[key] = data[key];
      changed = true;
    }
  }

  if (changed) {
    showDataCard();
  }
}

function showDataCard() {
  const d = state.extractedData;
  const hasAny = d.name || d.date || d.time || d.title;
  if (!hasAny) return;

  dataCard.style.display = 'block';
  $('#dataName').textContent = d.name || '—';
  $('#dataDate').textContent = d.date ? formatDate(d.date) : '—';
  $('#dataTime').textContent = d.time ? formatTime(d.time) : '—';
  $('#dataTitle').textContent = d.title || '—';
}

// ========================================
// CALENDAR INTEGRATION
// ========================================

async function createCalendarEvent() {
  if (!state.googleConnected) {
    addMessage('agent', 'Please connect your Google Calendar first using the button in the header, then I\'ll create the event for you.');
    await speak('Please connect your Google Calendar first using the button at the top. Then I\'ll create the event for you.');
    return;
  }

  setStatus('Creating calendar event...', 'processing');

  try {
    const res = await fetch('/api/calendar/create-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state.extractedData)
    });

    const data = await res.json();

    if (data.success) {
      showSuccessCard(data.event);
      const successMsg = `Your meeting "${data.event.summary}" has been created successfully! You can find it in your Google Calendar.`;
      addMessage('agent', successMsg);
      await speak(successMsg);
      state.isConversationActive = false;
      setStatus('Meeting scheduled! Click mic to start a new conversation.', '');
      updateMicUI();
    } else {
      addMessage('agent', `I couldn't create the event: ${data.error}. Please try connecting your Google Calendar again.`);
      await speak("I had trouble creating the event. Please reconnect your Google Calendar and try again.");
    }

  } catch (error) {
    console.error('Calendar error:', error);
    addMessage('agent', 'There was an error creating the calendar event. Please try again.');
    await speak('There was an error creating the event. Please try again.');
  }
}

function showSuccessCard(event) {
  successCard.style.display = 'flex';
  $('#successDetails').textContent = `"${event.summary}" — ${formatDate(event.start.dateTime || event.start.date)}`;
  $('#calendarLink').href = event.htmlLink;
}

async function checkGoogleAuth() {
  try {
    const res = await fetch('/api/auth/status');
    const data = await res.json();
    state.googleConnected = data.connected;
    updateGoogleButton();
  } catch (e) {
    // Not connected
  }
}

function updateGoogleButton() {
  if (state.googleConnected) {
    googleConnectBtn.classList.add('connected');
    googleBtnText.textContent = 'Calendar Connected';
  } else {
    googleConnectBtn.classList.remove('connected');
    googleBtnText.textContent = 'Connect Calendar';
  }
}

// ========================================
// UI HELPERS
// ========================================

function setStatus(text, className) {
  statusText.textContent = text;
  statusText.className = 'status-text' + (className ? ` ${className}` : '');
}

function updateMicUI() {
  if (state.isListening || (state.isConversationActive && !state.isSpeaking && !state.isProcessing)) {
    micButton.classList.add('listening');
    micIcon.style.display = 'none';
    stopIcon.style.display = 'block';
    micPulse.classList.add('active');
  } else {
    micButton.classList.remove('listening');
    micIcon.style.display = 'block';
    stopIcon.style.display = 'none';
    micPulse.classList.remove('active');
  }
}

function addMessage(role, text) {
  const label = role === 'user' ? 'You' : 'Ava';
  const div = document.createElement('div');
  div.className = `message ${role}`;
  div.innerHTML = `
    <span class="message-label">${label}</span>
    <div class="message-bubble">${escapeHtml(text)}</div>
  `;
  transcriptMessages.appendChild(div);
  transcriptMessages.scrollTop = transcriptMessages.scrollHeight;
}

function addThinkingIndicator() {
  const div = document.createElement('div');
  div.className = 'message agent';
  div.id = 'thinkingIndicator';
  div.innerHTML = `
    <span class="message-label">Ava</span>
    <div class="message-bubble">
      <div class="thinking-dots">
        <span></span><span></span><span></span>
      </div>
    </div>
  `;
  transcriptMessages.appendChild(div);
  transcriptMessages.scrollTop = transcriptMessages.scrollHeight;
}

function removeThinkingIndicator() {
  const el = document.getElementById('thinkingIndicator');
  if (el) el.remove();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(dateStr) {
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return dateStr;
  }
}

function formatTime(timeStr) {
  try {
    const [h, m] = timeStr.split(':');
    const d = new Date();
    d.setHours(parseInt(h), parseInt(m));
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return timeStr;
  }
}

// ========================================
// VOICE VISUALIZER (Canvas)
// ========================================

let animationFrame;
let rings = [];

function initVisualizer() {
  const dpr = window.devicePixelRatio || 1;
  const size = parseInt(getComputedStyle(canvas).width);
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  ctx.scale(dpr, dpr);

  // Create concentric rings
  rings = [];
  for (let i = 0; i < 4; i++) {
    rings.push({
      radius: 30 + i * 18,
      baseRadius: 30 + i * 18,
      opacity: 0.15 + (3 - i) * 0.08,
      speed: 0.02 + i * 0.01,
      offset: Math.random() * Math.PI * 2
    });
  }

  animate();
}

function animate() {
  const size = parseInt(getComputedStyle(canvas).width);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const now = Date.now() / 1000;
  const isActive = state.isListening || state.isSpeaking;
  const activeScale = isActive ? 1.0 : 0.3;

  // Central glow
  const glowSize = isActive ? 60 : 40;
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowSize);

  if (state.isListening) {
    gradient.addColorStop(0, 'rgba(255, 77, 106, 0.3)');
    gradient.addColorStop(1, 'rgba(255, 77, 106, 0)');
  } else if (state.isSpeaking) {
    gradient.addColorStop(0, 'rgba(124, 92, 252, 0.3)');
    gradient.addColorStop(1, 'rgba(124, 92, 252, 0)');
  } else if (state.isProcessing) {
    gradient.addColorStop(0, 'rgba(255, 170, 68, 0.25)');
    gradient.addColorStop(1, 'rgba(255, 170, 68, 0)');
  } else {
    gradient.addColorStop(0, 'rgba(0, 212, 170, 0.2)');
    gradient.addColorStop(1, 'rgba(0, 212, 170, 0)');
  }

  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(cx, cy, glowSize, 0, Math.PI * 2);
  ctx.fill();

  // Draw rings
  rings.forEach((ring, i) => {
    const wobble = Math.sin(now * ring.speed * 10 + ring.offset) * 8 * activeScale;
    const r = ring.baseRadius + wobble;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = state.isListening
      ? `rgba(255, 77, 106, ${ring.opacity * activeScale})`
      : state.isSpeaking
        ? `rgba(124, 92, 252, ${ring.opacity * activeScale})`
        : state.isProcessing
          ? `rgba(255, 170, 68, ${ring.opacity * activeScale})`
          : `rgba(0, 212, 170, ${ring.opacity * 0.5})`;
    ctx.lineWidth = isActive ? 2 : 1;
    ctx.stroke();
  });

  // Center dot
  ctx.beginPath();
  ctx.arc(cx, cy, 5 + Math.sin(now * 2) * 2 * activeScale, 0, Math.PI * 2);
  ctx.fillStyle = state.isListening
    ? 'rgba(255, 77, 106, 0.8)'
    : state.isSpeaking
      ? 'rgba(124, 92, 252, 0.8)'
      : 'rgba(0, 212, 170, 0.6)';
  ctx.fill();

  animationFrame = requestAnimationFrame(animate);
}

// ========================================
// EVENT HANDLERS
// ========================================

micButton.addEventListener('click', () => {
  if (state.isConversationActive) {
    stopConversation();
  } else {
    startConversation();
  }
});

googleConnectBtn.addEventListener('click', () => {
  if (state.googleConnected) return;
  const popup = window.open('/api/auth/google', 'google-auth', 'width=500,height=600');
});

// Listen for Google auth success message from popup
window.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'google-auth-success') {
    state.googleConnected = true;
    updateGoogleButton();
    addMessage('agent', 'Google Calendar connected successfully! ✨');
  }
});

// ========================================
// INIT
// ========================================
document.addEventListener('DOMContentLoaded', () => {
  const supported = initSpeechRecognition();
  if (!supported) {
    addMessage('agent', '⚠️ Your browser does not support speech recognition. Please use Google Chrome or Microsoft Edge for the best experience.');
  }
  initVisualizer();
  checkGoogleAuth();
});
