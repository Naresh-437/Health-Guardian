import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { HeartPulse, Trash2, PhoneCall, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { addCheckIn, deleteCheckIn } from '../lib/patientService';
import type { HealthCheckIn, RiskLevel } from '../types';

interface CheckInViewProps {
  uid: string;
  checkIns: HealthCheckIn[];
  onRefresh: () => Promise<void>;
}

const URGENT_KEYWORDS = [
  'chest pain',
  'shortness of breath',
  'difficulty breathing',
  'unconscious',
  'fainting',
  'stroke',
  'severe bleeding',
  'slurred speech',
  'face droop',
  'seizure',
  'numbness',
  'heart attack',
];

export function CheckInView({ uid, checkIns, onRefresh }: CheckInViewProps) {
  const { t } = useTranslation();
  const today = new Date().toISOString().slice(0, 10);

  const [checkInDate, setCheckInDate] = useState(today);
  const [mood, setMood] = useState('Well');
  const [energyLevel, setEnergyLevel] = useState(7);
  const [sleepHours, setSleepHours] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [systolicBp, setSystolicBp] = useState('');
  const [diastolicBp, setDiastolicBp] = useState('');
  const [spo2, setSpo2] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedRisk, setSavedRisk] = useState<RiskLevel | null>(null);

  const computeRisk = (): { riskLevel: RiskLevel; guidanceSummary: string } => {
    const symLower = symptoms.toLowerCase();
    const temp = temperatureC ? Number(temperatureC) : undefined;
    const hr = heartRate ? Number(heartRate) : undefined;
    const sys = systolicBp ? Number(systolicBp) : undefined;
    const oxy = spo2 ? Number(spo2) : undefined;

    const hasUrgentKeyword = URGENT_KEYWORDS.some((kw) => symLower.includes(kw));
    if (
      hasUrgentKeyword ||
      (oxy !== undefined && oxy < 92) ||
      (temp !== undefined && temp >= 39.5) ||
      (sys !== undefined && (sys >= 180 || sys < 85)) ||
      (hr !== undefined && (hr >= 130 || hr < 45))
    ) {
      return { riskLevel: 'high', guidanceSummary: t('checkin.highRiskNote') };
    }

    if (
      mood === 'Unwell' ||
      mood === 'In Pain' ||
      energyLevel <= 4 ||
      (temp !== undefined && temp >= 37.8) ||
      (oxy !== undefined && oxy < 95) ||
      (sys !== undefined && sys >= 145) ||
      (hr !== undefined && hr >= 105)
    ) {
      return { riskLevel: 'moderate', guidanceSummary: t('checkin.moderateRiskNote') };
    }

    return { riskLevel: 'low', guidanceSummary: t('checkin.lowRiskNote') };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedRisk(null);
    setSaving(true);
    try {
      const { riskLevel, guidanceSummary } = computeRisk();
      await addCheckIn(uid, {
        checkInDate,
        mood,
        energyLevel,
        sleepHours: sleepHours ? Number(sleepHours) : undefined,
        temperatureC: temperatureC ? Number(temperatureC) : undefined,
        heartRate: heartRate ? Number(heartRate) : undefined,
        systolicBp: systolicBp ? Number(systolicBp) : undefined,
        diastolicBp: diastolicBp ? Number(diastolicBp) : undefined,
        spo2: spo2 ? Number(spo2) : undefined,
        symptoms,
        notes,
        riskLevel,
        guidanceSummary,
      });
      setSavedRisk(riskLevel);
      setSymptoms('');
      setNotes('');
      setTemperatureC('');
      setHeartRate('');
      setSystolicBp('');
      setDiastolicBp('');
      setSpo2('');
      setSleepHours('');
      await onRefresh();
    } catch {
      setError('Unable to save check-in. Please verify your values and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCheckIn(uid, id);
      await onRefresh();
    } catch {
      setError('Could not delete check-in.');
    }
  };

  const moodOptions = [
    { value: 'Well', label: t('checkin.moodGood') },
    { value: 'Tired', label: t('checkin.moodTired') },
    { value: 'Stressed', label: t('checkin.moodAnxious') },
    { value: 'Unwell', label: t('checkin.moodUnwell') },
    { value: 'In Pain', label: t('checkin.moodPain') },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('checkin.title')}</h1>
        <p className="text-sm text-slate-600 mt-1">{t('checkin.subtitle')}</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {error}
            </div>
          )}

          {savedRisk && (
            <div
              className={`p-4 rounded-lg border text-xs flex items-start justify-between gap-3 ${
                savedRisk === 'high'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : savedRisk === 'moderate'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {savedRisk === 'low' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <p className="leading-relaxed">
                  {savedRisk === 'high'
                    ? t('checkin.highRiskNote')
                    : savedRisk === 'moderate'
                    ? t('checkin.moderateRiskNote')
                    : t('checkin.lowRiskNote')}
                </p>
              </div>
              {savedRisk === 'high' && (
                <a
                  href="tel:112"
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-red-600 text-white font-semibold rounded-md shrink-0"
                >
                  <PhoneCall className="w-3 h-3" />
                  112
                </a>
              )}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('checkin.date')}
              </label>
              <input
                type="date"
                required
                value={checkInDate}
                onChange={(e) => setCheckInDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t('checkin.energy')}:{' '}
                <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                  {energyLevel}/10
                </span>
              </label>
              <input
                type="range"
                min={1}
                max={10}
                value={energyLevel}
                onChange={(e) => setEnergyLevel(Number(e.target.value))}
                className="w-full accent-[#0F766E] mt-2"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              {t('checkin.mood')}
            </label>
            <div className="flex flex-wrap gap-2">
              {moodOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMood(opt.value)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    mood === opt.value
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('checkin.sleep')}
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={24}
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                placeholder="7.5"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('checkin.temperature')}
              </label>
              <input
                type="number"
                step="0.1"
                min={30}
                max={45}
                value={temperatureC}
                onChange={(e) => setTemperatureC(e.target.value)}
                placeholder="36.8"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('checkin.heartRate')}
              </label>
              <input
                type="number"
                min={25}
                max={240}
                value={heartRate}
                onChange={(e) => setHeartRate(e.target.value)}
                placeholder="72"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('checkin.systolic')}
              </label>
              <input
                type="number"
                min={50}
                max={280}
                value={systolicBp}
                onChange={(e) => setSystolicBp(e.target.value)}
                placeholder="120"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('checkin.diastolic')}
              </label>
              <input
                type="number"
                min={30}
                max={180}
                value={diastolicBp}
                onChange={(e) => setDiastolicBp(e.target.value)}
                placeholder="80"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('checkin.spo2')}
              </label>
              <input
                type="number"
                min={50}
                max={100}
                value={spo2}
                onChange={(e) => setSpo2(e.target.value)}
                placeholder="98"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('checkin.symptoms')}
            </label>
            <input
              type="text"
              maxLength={800}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder={t('checkin.symptomsPlaceholder')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('checkin.notes')}
            </label>
            <textarea
              rows={3}
              maxLength={1200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? t('common.saving') : t('checkin.submit')}
          </button>
        </form>

        {/* History list */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            {t('checkin.historyTitle')}
          </h2>

          {checkIns.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <HeartPulse className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-xs text-slate-500">{t('common.noData')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {checkIns.map((ci) => (
                <li key={ci.id} className="py-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {ci.checkInDate}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-700">{ci.mood}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span
                        className={`font-semibold ${
                          ci.riskLevel === 'high'
                            ? 'text-red-700'
                            : ci.riskLevel === 'moderate'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {ci.riskLevel === 'high'
                          ? t('dashboard.riskHigh')
                          : ci.riskLevel === 'moderate'
                          ? t('dashboard.riskModerate')
                          : t('dashboard.riskLow')}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 mt-1.5 tabular-nums">
                      Energy {ci.energyLevel}/10
                      {ci.temperatureC ? ` · ${ci.temperatureC}°C` : ''}
                      {ci.heartRate ? ` · ${ci.heartRate} bpm` : ''}
                      {ci.systolicBp && ci.diastolicBp
                        ? ` · ${ci.systolicBp}/${ci.diastolicBp} mmHg`
                        : ''}
                      {ci.spo2 ? ` · SpO₂ ${ci.spo2}%` : ''}
                    </p>

                    {ci.symptoms && (
                      <p className="text-xs text-slate-700 mt-1">Symptoms: {ci.symptoms}</p>
                    )}
                    {ci.notes && (
                      <p className="text-xs text-slate-500 mt-1">{ci.notes}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(ci.id)}
                    aria-label={t('common.delete')}
                    className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
