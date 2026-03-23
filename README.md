# 🎙️ Ava — Voice Scheduling Agent

A real-time voice assistant that schedules meetings through natural conversation and creates Google Calendar events.

![Voice Agent](https://img.shields.io/badge/AI-Voice%20Agent-00d4aa?style=for-the-badge)
![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-GPT--4o--mini-412991?style=for-the-badge&logo=openai&logoColor=white)

## ✨ Features

- **🎤 Voice Input**: Browser-native speech recognition (Web Speech API)
- **🔊 Voice Output**: Natural text-to-speech responses
- **🤖 AI Conversation**: GPT-4o-mini powered intelligent scheduling flow
- **📅 Google Calendar**: Real OAuth 2.0 integration for event creation
- **🎨 Premium UI**: Dark glassmorphism design with animated voice visualizer

## 🚀 Quick Start

### Prerequisites
- **Node.js 18+** installed
- **OpenAI API Key** ([Get one here](https://platform.openai.com/api-keys))
- **Google Cloud OAuth 2.0 credentials** (see setup below)

### 1. Install Dependencies
```bash
cd chatbot
npm install
```

### 2. Set Up Environment Variables
```bash
cp .env.example .env
```
Edit `.env` with your API keys:
```
OPENAI_API_KEY=sk-your-key-here
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-secret
SESSION_SECRET=any-random-string
BASE_URL=http://localhost:3000
```

### 3. Google Calendar Setup
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project (or select existing)
3. Enable **Google Calendar API**
4. Go to **Credentials** → **Create Credentials** → **OAuth 2.0 Client ID**
5. Application type: **Web application**
6. Add Authorized redirect URI: `http://localhost:3000/api/auth/google/callback`
7. Copy the **Client ID** and **Client Secret** to your `.env` file

### 4. Run the App
```bash
npm start
```
Open **http://localhost:3000** in Chrome or Edge.

## 🗣️ How It Works

1. Click the **microphone button** to start
2. **Ava greets you** and asks for your name
3. Tell her your **preferred date and time**
4. Optionally provide a **meeting title**
5. **Confirm the details** — Ava creates the event in your Google Calendar!

## 🏗️ Tech Stack

| Component | Technology |
|-----------|-----------|
| Backend | Node.js + Express |
| AI / LLM | OpenAI GPT-4o-mini |
| Voice Input | Web Speech API (SpeechRecognition) |
| Voice Output | Web Speech API (SpeechSynthesis) |
| Calendar | Google Calendar API (OAuth 2.0) |
| Frontend | Vanilla HTML/CSS/JS |

## 📁 Project Structure

```
chatbot/
├── server.js           # Express backend + API routes
├── prompts.js          # OpenAI system prompt configuration
├── package.json        # Dependencies and scripts
├── .env.example        # Environment variable template
├── render.yaml         # Render deployment config
├── public/
│   ├── index.html      # Main HTML page
│   ├── styles.css      # Premium dark theme styles
│   └── app.js          # Voice engine + conversation manager
└── README.md           # This file
```

## 🌐 Deployment (Render)

1. Push code to a GitHub repository
2. Go to [Render Dashboard](https://render.com/) → **New Web Service**
3. Connect your GitHub repo
4. Set the following:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
5. Add environment variables in Render dashboard
6. Update `BASE_URL` to your Render URL (e.g., `https://your-app.onrender.com`)
7. Update Google OAuth redirect URI to match

## 📝 Browser Support

| Browser | Voice Input | Voice Output |
|---------|------------|-------------|
| Chrome | ✅ | ✅ |
| Edge | ✅ | ✅ |
| Firefox | ❌ | ✅ |
| Safari | ⚠️ Partial | ✅ |

## License

MIT
