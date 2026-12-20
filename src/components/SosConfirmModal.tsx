import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, PhoneCall, MapPin, Loader2, X, ShieldAlert } from 'lucide-react';
import {
  createSosAlertRecord,
  getAuthHeaders,
  updateSosAlertStatus,
} from '../lib/patientService';
import type { EmergencyContact, HealthRecord, PatientProfile, SavedHospital, SosStatus } from '../types';

interface SosConfirmModalProps {
  uid: string;
  mode: 'live' | 'test';
  profile: PatientProfile;
  treatmentHospital: SavedHospital | null;
  contacts: EmergencyContact[];
  records: HealthRecord[];
  onClose: () => void;
  onDispatched: () => Promise<void>;
}

export function SosConfirmModal({
  uid,
  mode,
  profile,
  treatmentHospital,
  contacts,
  records,
  onClose,
  onDispatched,
}: SosConfirmModalProps) {
  const { t } = useTranslation();
  const [includeMedical, setIncludeMedical] = useState(profile.consentShareMedicalInSos);
  const [includeContacts, setIncludeContacts] = useState(profile.consentNotifyContactsInSos);
  const [dispatching, setDispatching] = useState(false);
  const [resultStatus, setResultStatus] = useState<SosStatus | null>(null);
  const [resultDetail, setResultDetail] = useState<string>('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locStatus, setLocStatus] = useState<string>('');

  const buildMedicalSummary = (): string => {
    if (!includeMedical) return '';
    const parts: string[] = [];
    if (profile.bloodGroup) parts.push(`Blood Group: ${profile.bloodGroup}`);
    if (profile.allergies) parts.push(`Allergies: ${profile.allergies}`);
    if (profile.existingConditions) parts.push(`Conditions: ${profile.existingConditions}`);
    if (profile.currentMedications) parts.push(`Medications: ${profile.currentMedications}`);
    const consentedRecords = records.filter((r) => r.consentToShare).slice(0, 3);
    if (consentedRecords.length > 0) {
      parts.push(
        `Consented Records: ${consentedRecords.map((r) => `${r.title} (${r.recordDate})`).join(', ')}`
      );
    }
    return parts.join(' | ').slice(0, 1450);
  };

  const handleConfirm = async () => {
    setDispatching(true);
    setLocStatus('');

    let capturedCoords: { lat: number; lng: number } | null = null;
    if (navigator.geolocation) {
      capturedCoords = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 6000 }
        );
      });
    }
    setCoords(capturedCoords);
    setLocStatus(
      capturedCoords ? t('sos.locationAcquired') : t('sos.locationUnavailable')
    );

    const mapUrl = capturedCoords
      ? `https://www.google.com/maps?q=${capturedCoords.lat.toFixed(6)},${capturedCoords.lng.toFixed(6)}`
      : '';
    const activeContacts = includeContacts ? contacts.filter((c) => c.notifyOnSos) : [];
    const medicalSummary = buildMedicalSummary();

    let alertId = '';
    try {
      // 1. Create initial Pending record in Firestore
      alertId = await createSosAlertRecord(uid, {
        mode,
        status: 'Pending',
        patientName: profile.displayName,
        patientCode: profile.patientCode,
        patientPhone: profile.phone || '',
        ...(capturedCoords ? { lat: capturedCoords.lat, lng: capturedCoords.lng, mapUrl } : {}),
        hospitalName: treatmentHospital?.name || '',
        hospitalPhone: treatmentHospital?.phone || '',
        hospitalIntegrated: Boolean(treatmentHospital?.healthGuardianIntegrated),
        notifiedContactsCount: 0,
        sharedMedicalSummary: medicalSummary,
        deliveryDetail: 'Preparing dispatch payload...',
        attemptCount: 1,
      });

      // 2. Call backend SOS dispatch (never falsely claims Delivered!)
      const headers = await getAuthHeaders();
      const res = await fetch('/api/sos/dispatch', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          patientName: profile.displayName,
          patientCode: profile.patientCode,
          patientPhone: profile.phone || '',
          lat: capturedCoords?.lat ?? null,
          lng: capturedCoords?.lng ?? null,
          mapUrl,
          hospitalName: treatmentHospital?.name || '',
          hospitalPhone: treatmentHospital?.phone || '',
          hospitalIntegrated: Boolean(treatmentHospital?.healthGuardianIntegrated),
          emergencyContacts: activeContacts.map((c) => ({
            name: c.name,
            phone: c.phone,
            email: c.email || '',
          })),
          sharedMedicalSummary: medicalSummary,
          timestamp: new Date().toISOString(),
        }),
      });

      const data = await res.json();
      const finalStatus: SosStatus =
        data.status === 'Delivered' ||
        data.status === 'Sent' ||
        data.status === 'Not Integrated' ||
        data.status === 'Failed'
          ? data.status
          : 'Failed';
      const detail = String(
        data.deliveryDetail || 'Unable to confirm delivery. Please call 112 or your hospital directly.'
      );
      const count = Number(data.notifiedContactsCount) || 0;

      await updateSosAlertStatus(uid, alertId, finalStatus, detail, count, 1);
      setResultStatus(finalStatus);
      setResultDetail(detail);
      await onDispatched();
    } catch {
      const failDetail = 'Network error dispatching SOS. Call 112 or your hospital immediately.';
      if (alertId) {
        await updateSosAlertStatus(uid, alertId, 'Failed', failDetail, 0, 1);
      }
      setResultStatus('Failed');
      setResultDetail(failDetail);
      await onDispatched();
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full overflow-hidden shadow-xl">
        {/* Header with immediate 112 calling */}
        <div
          className={`px-6 py-4 flex items-center justify-between gap-4 border-b ${
            mode === 'live' ? 'bg-red-600 text-white border-red-700' : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h2 className="text-base font-bold">
              {mode === 'live' ? t('sos.confirmTitle') : t('sos.confirmTestTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Always-unblocked 112 emergency call option */}
          <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-red-900">
              For life-threatening emergencies, call immediately:
            </span>
            <a
              href="tel:112"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 shrink-0 whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              {t('common.call112')}
            </a>
          </div>

          {!resultStatus ? (
            <>
              <p className="text-xs text-slate-600 leading-relaxed">{t('sos.confirmDesc')}</p>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <p>
                  <span className="text-slate-500">Patient:</span>{' '}
                  <span className="font-semibold text-slate-900">{profile.displayName}</span>{' '}
                  <span className="font-mono text-slate-500">({profile.patientCode})</span>
                </p>
                <p>
                  <span className="text-slate-500">Treatment Hospital:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {treatmentHospital ? treatmentHospital.name : 'Not selected'}
                  </span>
                </p>
                {treatmentHospital && !treatmentHospital.healthGuardianIntegrated && (
                  <p className="flex items-start gap-1.5 text-amber-800 pt-1">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{t('hospitals.integrationWarning')}. Direct phone calling will be shown.</span>
                  </p>
                )}
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMedical}
                  onChange={(e) => setIncludeMedical(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E] mt-0.5"
                />
                <span>{t('sos.consentSummaryLabel')}</span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeContacts}
                  onChange={(e) => setIncludeContacts(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E] mt-0.5"
                />
                <span>
                  {t('sos.notifyContactsLabel')} ({contacts.filter((c) => c.notifyOnSos).length})
                </span>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={dispatching}
                  onClick={() => void handleConfirm()}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-60 ${
                    mode === 'live' ? 'bg-red-600 hover:bg-red-700' : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {dispatching && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('sos.confirmBtn')}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-xl border text-xs space-y-2 ${
                  resultStatus === 'Delivered'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : resultStatus === 'Not Integrated'
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                <p className="text-sm font-bold">
                  {t('sos.statusLabel')}: {resultStatus}
                  {mode === 'test' ? ' (Test Mode)' : ''}
                </p>
                <p className="leading-relaxed">{resultDetail}</p>
                {locStatus && (
                  <p className="flex items-center gap-1.5 text-[11px] opacity-90 pt-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {locStatus}
                    {coords ? ` (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})` : ''}
                  </p>
                )}
              </div>

              {treatmentHospital?.phone && (
                <a
                  href={`tel:${treatmentHospital.phone}`}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-[#115E59]"
                >
                  <PhoneCall className="w-4 h-4" />
                  Call {treatmentHospital.name}: {treatmentHospital.phone}
                </a>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {t('common.close')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
