import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Initialize Firebase Admin (only projectId needed for cryptographic verifyIdToken)
const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

// Initialize Gemini API clients (server-side only)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Confined local directory for uploaded patient medical records (outside public/dist)
const UPLOADS_ROOT = path.resolve(process.cwd(), 'data', 'uploads');
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const ALLOWED_MIME_MAP: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function getSafeUserDir(uid: string): string {
  if (!SAFE_ID_REGEX.test(uid)) {
    throw new Error('Invalid user identifier');
  }
  const userDir = path.resolve(UPLOADS_ROOT, uid);
  if (!userDir.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error('Forbidden path');
  }
  return userDir;
}

function sanitizeFilename(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120) || 'record';
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 502,
      message: 'The assistant service key needs attention in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Assistant quota is temporarily busy. Please try again shortly.',
    };
  }
  return {
    status: 500,
    message: 'Unable to reach Health Guardian Assistant right now. Please try again.',
  };
}

interface AuthedRequest extends Request {
  uid?: string;
  userEmail?: string;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.uid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication session' });
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_MAP[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, JPEG, PNG, and WebP files are permitted'));
    }
  },
});

const app = express();
app.use(express.json({ limit: '12mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// 1. Multilingual AI Assistant Chat
app.post('/api/assistant/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const {
      message,
      preferredLanguage = 'en',
      autoDetectLanguage = true,
      history = [],
      patientContext = {},
    } = req.body ?? {};

    if (typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Message text is required' });
      return;
    }

    const cleanMessage = message.trim().slice(0, 2000);
    const langLabel = typeof preferredLanguage === 'string' ? preferredLanguage.slice(0, 20) : 'en';

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter(
            (item) =>
              item &&
              (item.role === 'user' || item.role === 'assistant') &&
              typeof item.text === 'string'
          )
          .map((item) => `${item.role === 'user' ? 'Patient' : 'Assistant'}: ${item.text.slice(0, 800)}`)
          .join('\n')
      : '';

    const contextLines: string[] = [];
    if (patientContext && typeof patientContext === 'object') {
      if (typeof patientContext.displayName === 'string' && patientContext.displayName) {
        contextLines.push(`Patient name: ${patientContext.displayName.slice(0, 80)}`);
      }
      if (typeof patientContext.bloodGroup === 'string' && patientContext.bloodGroup) {
        contextLines.push(`Blood group: ${patientContext.bloodGroup.slice(0, 10)}`);
      }
      if (typeof patientContext.existingConditions === 'string' && patientContext.existingConditions) {
        contextLines.push(`Recorded conditions: ${patientContext.existingConditions.slice(0, 400)}`);
      }
      if (typeof patientContext.allergies === 'string' && patientContext.allergies) {
        contextLines.push(`Allergies: ${patientContext.allergies.slice(0, 300)}`);
      }
      if (typeof patientContext.currentMedications === 'string' && patientContext.currentMedications) {
        contextLines.push(`User-entered medications: ${patientContext.currentMedications.slice(0, 400)}`);
      }
      if (typeof patientContext.treatmentHospital === 'string' && patientContext.treatmentHospital) {
        contextLines.push(`Saved treatment hospital: ${patientContext.treatmentHospital.slice(0, 200)}`);
      }
      if (typeof patientContext.recentCheckInSummary === 'string' && patientContext.recentCheckInSummary) {
        contextLines.push(`Latest health check-in: ${patientContext.recentCheckInSummary.slice(0, 300)}`);
      }
      if (typeof patientContext.recordsSummary === 'string' && patientContext.recordsSummary) {
        contextLines.push(`Saved health records summary: ${patientContext.recordsSummary.slice(0, 400)}`);
      }
    }

    const systemInstruction = [
      'You are "Health Guardian Assistant", a compassionate, clear, multilingual healthcare guidance assistant inside the Health Guardian early health warning platform.',
      autoDetectLanguage
        ? `LANGUAGE RULE: Automatically identify the language used in the patient's latest message (including English, Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali, Marathi, Spanish, French, Arabic, Chinese, Portuguese, and other languages, plus code-mixed conversational speech like Tanglish/Hinglish). ALWAYS write your "reply", "disclaimer", and "followUpSuggestions" in the SAME language the patient used. If the language is ambiguous (e.g., short greeting or numbers), default to locale "${langLabel}".`
        : `LANGUAGE RULE: Respond in the user's selected application language locale "${langLabel}".`,
      'CLINICAL SAFETY RULES (ABSOLUTE):',
      '1. NEVER provide a definitive medical diagnosis.',
      '2. NEVER prescribe medications, dosages, or change prescribed treatment plans.',
      '3. Always speak plainly, warmly, and concisely (ideal for being read aloud via text-to-speech, roughly 2–5 short sentences unless the user asks for detailed steps). Avoid markdown symbols like ** or # so TTS sounds natural.',
      '4. If the patient mentions potentially urgent or life-threatening symptoms (e.g., chest pain/pressure, severe shortness of breath, sudden face drooping/arm weakness/slurred speech, uncontrolled bleeding, fainting/unconsciousness, severe allergic swelling, seizures, high fever with stiff neck, poisoning, self-harm/suicidal thoughts), set "isUrgent": true and immediately advise calling emergency services (e.g. 112 in India or local emergency number) or going to the nearest emergency department without delay.',
      '5. Always include a short, calm disclaimer reminding the patient that Health Guardian Assistant provides general information and is not a replacement for a qualified healthcare professional.',
      '6. You may answer questions about the patient context provided below (reminders, saved records, saved hospital) without inventing facts or hospital phone numbers.',
    ].join('\n');

    const promptText = [
      contextLines.length ? `PATIENT CONTEXT (provided by user account):\n${contextLines.join('\n')}` : '',
      safeHistory ? `RECENT CONVERSATION:\n${safeHistory}` : '',
      `LATEST PATIENT MESSAGE:\n${cleanMessage}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptText,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: {
              type: 'string',
              description: 'Plain spoken-friendly response in the patient language with no markdown symbols.',
            },
            detectedLanguage: {
              type: 'string',
              description: 'Human-readable name of the detected language, e.g. Tamil, Hindi, English.',
            },
            languageCode: {
              type: 'string',
              description: 'BCP-47 language tag, e.g. en-IN, ta-IN, hi-IN, te-IN, ml-IN, kn-IN, bn-IN, mr-IN, es-ES, fr-FR.',
            },
            isUrgent: {
              type: 'boolean',
              description: 'True if symptoms or situation require immediate emergency medical attention.',
            },
            urgencyReason: {
              type: 'string',
              description: 'Short explanation if isUrgent is true, otherwise empty string.',
            },
            followUpSuggestions: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 3 brief helpful follow-up questions in the same language.',
            },
            disclaimer: {
              type: 'string',
              description: 'Brief disclaimer in the same language noting this is not a substitute for a qualified doctor.',
            },
          },
          required: ['reply', 'detectedLanguage', 'languageCode', 'isUrgent', 'urgencyReason', 'followUpSuggestions', 'disclaimer'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() || '{}';
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      parsed = {
        reply: rawJson || 'I am here to help. Please tell me more about how you are feeling.',
        detectedLanguage: langLabel,
        languageCode: langLabel,
        isUrgent: false,
        urgencyReason: '',
        followUpSuggestions: [],
        disclaimer: 'Health Guardian Assistant provides general information only and is not a replacement for a qualified healthcare professional.',
      };
    }

    res.json(parsed);
  } catch (error) {
    const mapped = mapGeminiError(error);
    console.error('Assistant chat error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 2. Multilingual Audio Transcription (gemini-3.5-transcribe on v1beta)
app.post('/api/assistant/transcribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const { audioBase64, mimeType = 'audio/webm', preferredLanguage = 'en' } = req.body ?? {};
    if (typeof audioBase64 !== 'string' || !audioBase64.trim()) {
      res.status(400).json({ error: 'Audio data is required' });
      return;
    }

    const allowedAudioMimes = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg'];
    const cleanMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
    const safeMime = allowedAudioMimes.includes(cleanMime) ? cleanMime : 'audio/webm';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64.slice(0, 12 * 1024 * 1024),
          mime_type: safeMime,
        },
        {
          type: 'text',
          text: `Transcribe this spoken healthcare message accurately in the original language spoken by the user (support Indian and international languages; default hint: ${String(preferredLanguage).slice(0, 20)}). Return only the exact transcript text with no extra commentary.`,
        },
      ],
      store: false,
    });

    res.json({ transcript: (interaction.output_text ?? '').trim() });
  } catch (error) {
    const mapped = mapGeminiError(error);
    console.error('Transcription error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 3. Multilingual Text-to-Speech (gemini-3.8-flash-lite-tts on v1beta)
app.post('/api/assistant/tts', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const { text, languageCode = 'en-IN' } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required' });
      return;
    }

    const cleanText = text.trim().slice(0, 1800);
    const cleanLang = typeof languageCode === 'string' ? languageCode.slice(0, 16) : 'en-IN';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: cleanText,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Calm, warm, reassuring healthcare assistant speaking clearly at a moderate pace',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: cleanLang,
            voice: 'Kore',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Speech synthesis returned no audio' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (error) {
    const mapped = mapGeminiError(error);
    console.error('TTS error:', error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 4. Secure Health Record File Upload
app.post('/api/records/upload', requireAuth, (req: AuthedRequest, res: Response) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'File upload failed' });
      return;
    }
    const file = req.file;
    if (!file || !req.uid) {
      res.status(400).json({ error: 'No file provided' });
      return;
    }
    const ext = ALLOWED_MIME_MAP[file.mimetype];
    if (!ext || !verifyMagicBytes(file.buffer, file.mimetype)) {
      res.status(400).json({ error: 'File content does not match an allowed PDF or image format' });
      return;
    }
    try {
      const userDir = getSafeUserDir(req.uid);
      fs.mkdirSync(userDir, { recursive: true });
      const fileId = `rec_${crypto.randomUUID().replace(/-/g, '')}`;
      const diskName = `${fileId}${ext}`;
      const targetPath = path.resolve(userDir, diskName);
      if (!targetPath.startsWith(userDir + path.sep)) {
        res.status(403).json({ error: 'Invalid upload destination' });
        return;
      }
      fs.writeFileSync(targetPath, file.buffer);
      res.status(201).json({
        fileId,
        fileName: sanitizeFilename(file.originalname),
        mimeType: file.mimetype,
        fileSize: file.size,
      });
    } catch (writeErr) {
      console.error('File save error:', writeErr);
      res.status(500).json({ error: 'Failed to store uploaded file securely' });
    }
  });
});

// 5. Secure Health Record File Download / Preview
app.get('/api/records/file/:fileId', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const fileId = req.params.fileId;
    if (!req.uid || !SAFE_ID_REGEX.test(fileId)) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const userDir = getSafeUserDir(req.uid);
    let matchedPath: string | null = null;
    let matchedMime = 'application/octet-stream';
    for (const [ext, mime] of Object.entries(EXT_TO_MIME)) {
      const candidate = path.resolve(userDir, `${fileId}${ext}`);
      if (candidate.startsWith(userDir + path.sep) && fs.existsSync(candidate)) {
        matchedPath = candidate;
        matchedMime = mime;
        break;
      }
    }
    if (!matchedPath) {
      res.status(404).json({ error: 'Record file not found' });
      return;
    }
    res.setHeader('Content-Type', matchedMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(matchedPath);
  } catch (err) {
    console.error('File read error:', err);
    res.status(500).json({ error: 'Unable to retrieve file' });
  }
});

// 6. Secure Health Record File Delete
app.delete('/api/records/file/:fileId', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const fileId = req.params.fileId;
    if (!req.uid || !SAFE_ID_REGEX.test(fileId)) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const userDir = getSafeUserDir(req.uid);
    for (const ext of Object.keys(EXT_TO_MIME)) {
      const candidate = path.resolve(userDir, `${fileId}${ext}`);
      if (candidate.startsWith(userDir + path.sep) && fs.existsSync(candidate)) {
        fs.unlinkSync(candidate);
      }
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('File delete error:', err);
    res.status(500).json({ error: 'Unable to delete file' });
  }
});

// 7. Honest SOS Emergency Alert Dispatch Endpoint
app.post('/api/sos/dispatch', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const {
      mode = 'test',
      patientName = '',
      patientCode = '',
      patientPhone = '',
      lat = null,
      lng = null,
      mapUrl = '',
      hospitalName = '',
      hospitalPhone = '',
      hospitalIntegrated = false,
      emergencyContacts = [],
      sharedMedicalSummary = '',
      timestamp = new Date().toISOString(),
    } = req.body ?? {};

    const cleanMode = mode === 'live' ? 'live' : 'test';
    const isHospitalIntegrated = Boolean(hospitalIntegrated);
    const contacts = Array.isArray(emergencyContacts) ? emergencyContacts.slice(0, 10) : [];
    const webhookUrl = (process.env.SOS_WEBHOOK_URL || '').trim();
    const webhookSecret = (process.env.SOS_WEBHOOK_SECRET || '').trim();

    const alertPayload = {
      event: 'health_guardian_sos',
      mode: cleanMode,
      timestamp: String(timestamp).slice(0, 64),
      patient: {
        uid: req.uid,
        name: String(patientName).slice(0, 120),
        patientCode: String(patientCode).slice(0, 32),
        phone: String(patientPhone).slice(0, 40),
      },
      location:
        typeof lat === 'number' && typeof lng === 'number'
          ? { lat, lng, mapUrl: String(mapUrl).slice(0, 400) }
          : null,
      hospital: {
        name: String(hospitalName).slice(0, 200),
        phone: String(hospitalPhone).slice(0, 60),
        integrated: isHospitalIntegrated,
      },
      emergencyContactsCount: contacts.length,
      consentedMedicalSummary: String(sharedMedicalSummary).slice(0, 1500),
    };

    // If hospital is NOT integrated with Health Guardian, NEVER falsely report delivery!
    if (!isHospitalIntegrated) {
      res.status(200).json({
        status: 'Not Integrated',
        hospitalIntegrated: false,
        notifiedContactsCount: 0,
        deliveryDetail:
          cleanMode === 'test'
            ? 'Test alert logged. Your saved hospital is not connected to Health Guardian direct dispatch, so no real hospital or emergency service was notified. Use the phone number or call 112 for real emergencies.'
            : 'Direct digital dispatch is unavailable because this hospital is not registered with Health Guardian notification integration. Call the hospital phone number directly or dial 112 immediately.',
        webhookConfigured: Boolean(webhookUrl),
      });
      return;
    }

    // Even when marked integrated, only claim Sent/Delivered when a real backend webhook confirms 2xx
    if (!webhookUrl) {
      res.status(200).json({
        status: 'Failed',
        hospitalIntegrated: true,
        notifiedContactsCount: 0,
        deliveryDetail:
          'No backend notification gateway (SOS_WEBHOOK_URL) is configured on this server. Call the hospital or dial 112 immediately.',
        webhookConfigured: false,
      });
      return;
    }

    if (!isSafeWebhookUrl(webhookUrl)) {
      res.status(400).json({
        status: 'Failed',
        hospitalIntegrated: true,
        notifiedContactsCount: 0,
        deliveryDetail: 'Configured SOS notification endpoint failed safety validation.',
      });
      return;
    }

    const bodyJson = JSON.stringify(alertPayload);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-HealthGuardian-Mode': cleanMode,
    };
    if (webhookSecret) {
      const signature = crypto
        .createHmac('sha256', webhookSecret)
        .update(bodyJson)
        .digest('hex');
      headers['X-HealthGuardian-Signature'] = `sha256=${signature}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const upstream = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: bodyJson,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (upstream.ok) {
        res.status(200).json({
          status: 'Delivered',
          hospitalIntegrated: true,
          notifiedContactsCount: contacts.length,
          deliveryDetail:
            cleanMode === 'test'
              ? `Test alert confirmed by configured notification gateway (HTTP ${upstream.status}).`
              : `Emergency alert confirmed by hospital notification gateway (HTTP ${upstream.status}). Still call 112 if immediate ambulance assistance is needed.`,
          webhookConfigured: true,
        });
      } else {
        res.status(200).json({
          status: 'Failed',
          hospitalIntegrated: true,
          notifiedContactsCount: 0,
          deliveryDetail: `Notification gateway returned HTTP ${upstream.status}. Please retry or call 112 immediately.`,
          webhookConfigured: true,
        });
      }
    } catch (fetchErr) {
      clearTimeout(timer);
      console.error('SOS webhook error:', fetchErr);
      res.status(200).json({
        status: 'Failed',
        hospitalIntegrated: true,
        notifiedContactsCount: 0,
        deliveryDetail: 'Network timeout contacting notification gateway. Please retry or call 112 immediately.',
        webhookConfigured: true,
      });
    }
  } catch (error) {
    console.error('SOS dispatch error:', error);
    res.status(500).json({
      status: 'Failed',
      deliveryDetail: 'Internal error preparing alert. Please call 112 or your hospital directly.',
    });
  }
});

// Mount Vite in development or serve built dist in production
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Health Guardian server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
