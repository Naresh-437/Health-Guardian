import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Mic,
  Square,
  Volume2,
  VolumeX,
  Send,
  Trash2,
  AlertTriangle,
  PhoneCall,
  Loader2,
  Globe2,
} from 'lucide-react';
import {
  addAssistantMessage,
  clearAssistantMessages,
  getAuthHeaders,
} from '../lib/patientService';
import { getLanguageOption } from '../lib/languages';
import type {
  AssistantMessage,
  HealthCheckIn,
  HealthRecord,
  PatientProfile,
  SavedHospital,
} from '../types';

interface AssistantViewProps {
  uid: string;
  profile: PatientProfile;
  messages: AssistantMessage[];
  checkIns: HealthCheckIn[];
  records: HealthRecord[];
  hospitals: SavedHospital[];
  onRefresh: () => Promise<void>;
}

const ASSISTANT_AVATAR = '/src/assets/images/assistant_avatar_1797781085004.jpg';

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AssistantView({
  uid,
  profile,
  messages,
  checkIns,
  records,
  hospitals,
  onRefresh,
}: AssistantViewProps) {
  const { t } = useTranslation();
  const [inputText, setInputText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [sending, setSending] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [lastDisclaimer, setLastDisclaimer] = useState<string>('');
  const [lastUrgencyReason, setLastUrgencyReason] = useState<string>('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const langOption = getLanguageOption(profile.preferredLanguage);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, liveTranscript]);

  useEffect(() => {
    return () => {
      stopSpeech();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const stopSpeech = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  const speakResponse = async (text: string, languageCode: string) => {
    if (muted || !text.trim()) return;
    stopSpeech();
    setSpeaking(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/tts', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.slice(0, 1500),
          languageCode: languageCode || langOption.bcp47,
        }),
      });
      if (!res.ok) throw new Error('TTS unavailable');
      const data = await res.json();
      if (data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        audioRef.current = audio;
        audio.onended = () => setSpeaking(false);
        audio.onerror = () => setSpeaking(false);
        await audio.play();
        return;
      }
    } catch {
      // Fallback to browser SpeechSynthesis if backend TTS fails
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = languageCode || langOption.bcp47;
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utterance);
        return;
      }
    }
    setSpeaking(false);
  };

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || sending) return;
    setError(null);
    setSending(true);
    setInputText('');
    setLiveTranscript('');

    try {
      await addAssistantMessage(uid, {
        role: 'user',
        text: clean,
        detectedLanguage: profile.autoDetectLanguage ? 'auto' : langOption.name,
        isUrgent: false,
      });
      await onRefresh();

      const treatmentHospital = hospitals.find((h) => h.isTreatmentHospital);
      const latestCheckIn = checkIns[0];
      const headers = await getAuthHeaders();

      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          preferredLanguage: profile.preferredLanguage,
          autoDetectLanguage: profile.autoDetectLanguage,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          patientContext: {
            displayName: profile.displayName,
            bloodGroup: profile.bloodGroup || '',
            existingConditions: profile.existingConditions || '',
            allergies: profile.allergies || '',
            currentMedications: profile.currentMedications || '',
            treatmentHospital: treatmentHospital
              ? `${treatmentHospital.name} (${treatmentHospital.address}${
                  treatmentHospital.phone ? `, ${treatmentHospital.phone}` : ''
                })`
              : '',
            recentCheckInSummary: latestCheckIn
              ? `${latestCheckIn.checkInDate}: mood ${latestCheckIn.mood}, energy ${latestCheckIn.energyLevel}/10, risk ${latestCheckIn.riskLevel}${
                  latestCheckIn.symptoms ? `, symptoms: ${latestCheckIn.symptoms}` : ''
                }`
              : '',
            recordsSummary: records
              .slice(0, 6)
              .map((r) => `${r.recordDate}: ${r.title} (${r.category})`)
              .join('; '),
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Assistant request failed');
      }

      const replyText = String(data.reply || '').trim() || 'I am here to help. Please try rephrasing your question.';
      const detectedLang = String(data.detectedLanguage || langOption.name);
      const detectedCode = String(data.languageCode || langOption.bcp47);
      const isUrgent = Boolean(data.isUrgent);

      await addAssistantMessage(uid, {
        role: 'assistant',
        text: replyText,
        detectedLanguage: detectedLang,
        isUrgent,
      });

      setSuggestions(Array.isArray(data.followUpSuggestions) ? data.followUpSuggestions.slice(0, 3) : []);
      setLastDisclaimer(typeof data.disclaimer === 'string' ? data.disclaimer : '');
      setLastUrgencyReason(isUrgent && typeof data.urgencyReason === 'string' ? data.urgencyReason : '');

      await onRefresh();
      if (!muted) {
        void speakResponse(replyText, detectedCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Health Guardian Assistant.');
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    stopSpeech();
    setLiveTranscript('');

    // Start browser SpeechRecognition for instant live transcription if available
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = langOption.bcp47;
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event) => {
          let text = '';
          for (let i = 0; i < event.results.length; i++) {
            text += event.results[i][0].transcript + ' ';
          }
          setLiveTranscript(text.trim());
        };
        rec.onerror = () => {
          // Audio recorder fallback handles transcription cleanly
        };
        rec.start();
        recognitionRef.current = rec;
      } catch {
        // ignore if unsupported in iframe
      }
    }

    // Always capture MediaRecorder audio for accurate multilingual Gemini transcription
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Microphone access is not available in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
        }
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          if (liveTranscript.trim()) {
            await sendMessage(liveTranscript.trim());
          }
          return;
        }
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result || '');
              const idx = result.indexOf(',');
              resolve(idx >= 0 ? result.slice(idx + 1) : result);
            };
            reader.onerror = () => reject(new Error('Failed to read audio'));
            reader.readAsDataURL(blob);
          });
          const headers = await getAuthHeaders();
          const res = await fetch('/api/assistant/transcribe', {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
              preferredLanguage: profile.preferredLanguage,
            }),
          });
          const data = await res.json();
          const finalTranscript = (data.transcript || liveTranscript || '').trim();
          if (finalTranscript) {
            setLiveTranscript(finalTranscript);
            await sendMessage(finalTranscript);
          } else {
            setError('Could not catch clear speech. Please try speaking closer to your microphone or type below.');
          }
        } catch {
          if (liveTranscript.trim()) {
            await sendMessage(liveTranscript.trim());
          } else {
            setError('Voice transcription failed. Please type your message instead.');
          }
        } finally {
          setTranscribing(false);
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setListening(true);
    } catch {
      setError('Microphone permission was denied. Allow microphone access or type your message below.');
    }
  };

  const stopRecording = () => {
    setListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await sendMessage(inputText);
  };

  const handleClear = async () => {
    stopSpeech();
    await clearAssistantMessages(uid, messages);
    setSuggestions([]);
    setLastUrgencyReason('');
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('assistant.title')}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 flex flex-wrap items-center gap-2">
            <span>{t('assistant.subtitle')}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E]">
              <Globe2 className="w-3.5 h-3.5" />
              {profile.autoDetectLanguage
                ? t('assistant.autoDetectOn')
                : `${t('assistant.autoDetectOff')} (${langOption.nativeName})`}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!muted) stopSpeech();
              setMuted(!muted);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-[#0F766E]" />}
            {muted ? t('assistant.unmute') : t('assistant.mute')}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white rounded-lg text-slate-600 hover:text-red-600 hover:border-red-200 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('assistant.clearChat')}
            </button>
          )}
        </div>
      </div>

      {/* Urgent clinical alert banner when triggered */}
      {lastUrgencyReason && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-950">{t('assistant.urgentTitle')}</p>
              <p className="text-xs text-red-800 mt-0.5">{lastUrgencyReason || t('assistant.urgentDesc')}</p>
            </div>
          </div>
          <a
            href="tel:112"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 shrink-0 whitespace-nowrap"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            {t('common.call112')}
          </a>
        </div>
      )}

      {/* Main conversation surface */}
      <div className="bg-white border border-slate-200 rounded-2xl flex flex-col h-[calc(100vh-260px)] min-h-[480px] max-h-[720px] overflow-hidden">
        {/* Scrollable messages */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {messages.length === 0 && !listening && !transcribing && (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-8">
              <img
                src={ASSISTANT_AVATAR}
                alt="Health Guardian Assistant"
                referrerPolicy="no-referrer"
                className="w-24 h-24 rounded-full object-cover border border-slate-200 mb-5"
              />
              <h2 className="text-lg font-semibold text-slate-900 mb-2">
                {t('assistant.emptyTitle')}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed mb-6">
                {t('assistant.emptyDesc')}
              </p>
              <div className="flex flex-col gap-2 w-full">
                {[t('assistant.suggestion1'), t('assistant.suggestion2'), t('assistant.suggestion3')].map(
                  (prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="px-4 py-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:border-[#0F766E] hover:bg-teal-50/40 transition-colors text-left cursor-pointer"
                    >
                      {prompt}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#0F766E] text-white'
                    : msg.isUrgent
                    ? 'bg-red-50 border border-red-200 text-red-950'
                    : 'bg-slate-50 border border-slate-200 text-slate-900'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.text}</p>
                {msg.role === 'assistant' && msg.detectedLanguage && (
                  <div className="flex items-center justify-between gap-4 mt-2 pt-2 border-t border-slate-200/70 text-[11px] text-slate-500">
                    <span>
                      {t('assistant.detected')}: {msg.detectedLanguage}
                    </span>
                    <button
                      type="button"
                      onClick={() => void speakResponse(msg.text, langOption.bcp47)}
                      className="inline-flex items-center gap-1 text-[#0F766E] hover:underline font-medium cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      Listen
                    </button>
                  </div>
                )}
              </div>
              {msg.isUrgent && (
                <a
                  href="tel:112"
                  className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  {t('common.call112')}
                </a>
              )}
            </div>
          ))}

          {/* Live transcription preview */}
          {(listening || transcribing || liveTranscript) && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900">
              {transcribing ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#0F766E]" />
              ) : (
                <Mic className="w-4 h-4 shrink-0 text-[#0F766E]" />
              )}
              <div className="min-w-0">
                <p className="font-semibold">
                  {transcribing ? t('assistant.transcribing') : t('assistant.listening')}
                </p>
                {liveTranscript && <p className="mt-0.5 text-teal-800">{liveTranscript}</p>}
              </div>
            </div>
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
              {t('assistant.thinking')}
            </div>
          )}

          {suggestions.length > 0 && !sending && (
            <div className="flex flex-wrap gap-2 pt-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void sendMessage(s)}
                  className="px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-[#0F766E] transition-colors cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Bottom controls */}
        <div className="border-t border-slate-200 p-4 bg-slate-50/70 space-y-2.5">
          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
            <button
              type="button"
              onClick={listening ? stopRecording : () => void startRecording()}
              disabled={sending || transcribing}
              aria-label={listening ? t('assistant.micStop') : t('assistant.micStart')}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                listening
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-[#0F766E] text-white hover:bg-[#115E59]'
              }`}
            >
              {listening ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {listening ? t('assistant.micStop') : t('assistant.micStart')}
              </span>
            </button>

            {speaking && (
              <button
                type="button"
                onClick={stopSpeech}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Stop Audio
              </button>
            )}

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={sending || listening}
              placeholder={t('assistant.placeholder')}
              className="flex-1 min-w-0 px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl"
            />

            <button
              type="submit"
              disabled={sending || listening || !inputText.trim()}
              aria-label={t('assistant.send')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-xl transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{t('assistant.send')}</span>
            </button>
          </form>

          <p className="text-[11px] text-slate-500 leading-snug">
            {lastDisclaimer || t('assistant.disclaimer')}
          </p>
        </div>
      </div>
    </div>
  );
}
