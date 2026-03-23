require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const { google } = require('googleapis');
const OpenAI = require('openai');
const path = require('path');
const { getSystemPrompt } = require('./prompts');

const app = express();
const PORT = process.env.PORT || 3000;

// --- Middleware ---
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'voice-scheduler-secret-key',
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 } // 24 hours
}));

// --- OpenAI Client (lazy-initialized) ---
// Supports both standard OpenAI and GitHub Models (or any OpenAI-compatible API)
let openai = null;
function getOpenAIClient() {
  if (!openai) {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY is not set. Please add it to your .env file.');
    }
    const config = { apiKey: process.env.OPENAI_API_KEY };
    if (process.env.OPENAI_BASE_URL) {
      config.baseURL = process.env.OPENAI_BASE_URL;
    }
    openai = new OpenAI(config);
  }
  return openai;
}

// --- Google OAuth 2.0 Setup ---
function createOAuth2Client() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.BASE_URL || `http://localhost:${PORT}`}/api/auth/google/callback`
  );
}

// ========================================
// API ROUTES
// ========================================

/**
 * POST /api/chat
 * Sends user message + conversation history to OpenAI.
 * Returns structured AI response with extracted scheduling data.
 */
app.post('/api/chat', async (req, res) => {
  try {
    const { message, history } = req.body;

    // Build messages array
    const messages = [
      { role: 'system', content: getSystemPrompt() },
      ...(history || []),
    ];

    if (message) {
      messages.push({ role: 'user', content: message });
    }

    const completion = await getOpenAIClient().chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: messages,
      temperature: 0.7,
      max_tokens: 500,
    });

    const rawContent = completion.choices[0].message.content.trim();

    // Parse JSON response
    let parsed;
    try {
      // Remove possible markdown code fences
      const cleaned = rawContent.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      parsed = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error('Failed to parse AI response as JSON:', rawContent);
      parsed = {
        message: rawContent,
        stage: 'error',
        data: { name: null, date: null, time: null, duration_minutes: 60, title: null },
        action: 'none'
      };
    }

    res.json({
      success: true,
      response: parsed,
      raw: rawContent
    });

  } catch (error) {
    console.error('Chat API error:', error.message);
    res.status(500).json({
      success: false,
      error: 'Failed to process message. Please check your OpenAI API key.'
    });
  }
});

/**
 * GET /api/auth/google
 * Initiates Google OAuth 2.0 flow for Calendar access.
 */
app.get('/api/auth/google', (req, res) => {
  const oauth2Client = createOAuth2Client();
  const scopes = ['https://www.googleapis.com/auth/calendar.events'];

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: scopes,
    prompt: 'consent',
  });

  res.redirect(authUrl);
});

/**
 * GET /api/auth/google/callback
 * Handles OAuth callback, stores tokens in session.
 */
app.get('/api/auth/google/callback', async (req, res) => {
  const { code } = req.query;

  if (!code) {
    return res.status(400).send('Authorization code missing.');
  }

  try {
    const oauth2Client = createOAuth2Client();
    const { tokens } = await oauth2Client.getToken(code);
    req.session.googleTokens = tokens;

    // Send a page that closes itself and notifies the parent
    res.send(`
      <!DOCTYPE html>
      <html>
        <head><title>Connected!</title></head>
        <body style="background:#0a0a1a;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Inter,sans-serif;">
          <div style="text-align:center;">
            <h2 style="color:#00d4aa;">✓ Google Calendar Connected!</h2>
            <p>This window will close automatically...</p>
          </div>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'google-auth-success' }, '*');
            }
            setTimeout(() => window.close(), 2000);
          </script>
        </body>
      </html>
    `);
  } catch (error) {
    console.error('OAuth callback error:', error.message);
    res.status(500).send('Failed to authenticate with Google. Please try again.');
  }
});

/**
 * GET /api/auth/status
 * Checks if user has connected Google Calendar.
 */
app.get('/api/auth/status', (req, res) => {
  res.json({
    connected: !!req.session.googleTokens
  });
});

/**
 * POST /api/calendar/create-event
 * Creates a Google Calendar event with the scheduling data.
 */
app.post('/api/calendar/create-event', async (req, res) => {
  try {
    const tokens = req.session.googleTokens;
    if (!tokens) {
      return res.status(401).json({
        success: false,
        error: 'Google Calendar not connected. Please connect first.'
      });
    }

    const { name, date, time, duration_minutes, title } = req.body;

    if (!date || !time) {
      return res.status(400).json({
        success: false,
        error: 'Date and time are required.'
      });
    }

    const oauth2Client = createOAuth2Client();
    oauth2Client.setCredentials(tokens);

    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    // Build event start/end times
    const startDateTime = new Date(`${date}T${time}:00`);
    const endDateTime = new Date(startDateTime.getTime() + (duration_minutes || 60) * 60000);

    const event = {
      summary: title || 'Meeting',
      description: `Meeting scheduled by Voice Scheduling Agent for ${name || 'User'}.`,
      start: {
        dateTime: startDateTime.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      end: {
        dateTime: endDateTime.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'popup', minutes: 30 },
          { method: 'popup', minutes: 10 },
        ],
      },
    };

    const created = await calendar.events.insert({
      calendarId: 'primary',
      resource: event,
    });

    // Refresh token if needed
    if (oauth2Client.credentials.access_token !== tokens.access_token) {
      req.session.googleTokens = oauth2Client.credentials;
    }

    res.json({
      success: true,
      event: {
        id: created.data.id,
        htmlLink: created.data.htmlLink,
        summary: created.data.summary,
        start: created.data.start,
        end: created.data.end,
      }
    });

  } catch (error) {
    console.error('Calendar create error:', error.message);
    res.status(500).json({
      success: false,
      error: 'Failed to create calendar event. Please reconnect Google Calendar.'
    });
  }
});

/**
 * Catch-all: serve the SPA
 */
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// --- Start Server ---
app.listen(PORT, () => {
  console.log(`\n🎙️  Voice Scheduling Agent running at http://localhost:${PORT}\n`);

  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes('your-')) {
    console.warn('⚠️  Warning: OPENAI_API_KEY is not set. Chat will not work.');
  }
  if (!process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID.includes('your-')) {
    console.warn('⚠️  Warning: Google OAuth credentials are not set. Calendar integration will not work.');
  }
});
