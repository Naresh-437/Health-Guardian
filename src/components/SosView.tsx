import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  PhoneCall,
  RotateCcw,
  ShieldAlert,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { getAuthHeaders, updateSosAlertStatus } from '../lib/patientService';
import type { SavedHospital, SosAlert, SosStatus } from '../types';

interface SosViewProps {
  uid: string;
  sosAlerts: SosAlert[];
  treatmentHospital: SavedHospital | null;
  onOpenSos: (mode: 'live' | 'test') => void;
  onRefresh: () => Promise<void>;
}

export function SosView({
  uid,
  sosAlerts,
  treatmentHospital,
  onOpenSos,
  onRefresh,
}: SosViewProps) {
  const { t } = useTranslation();
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const handleRetry = async (alert: SosAlert) => {
    setRetryingId(alert.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/sos/dispatch', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: alert.mode,
          patientName: alert.patientName,
          patientCode: alert.patientCode,
          patientPhone: alert.patientPhone || '',
          lat: alert.lat ?? null,
          lng: alert.lng ?? null,
          mapUrl: alert.mapUrl || '',
          hospitalName: alert.hospitalName || '',
          hospitalPhone: alert.hospitalPhone || '',
          hospitalIntegrated: alert.hospitalIntegrated,
          emergencyContacts: [],
          sharedMedicalSummary: alert.sharedMedicalSummary || '',
          timestamp: new Date().toISOString(),
        }),
      });
      const data = await res.json();
      const nextStatus: SosStatus =
        data.status === 'Delivered' ||
        data.status === 'Sent' ||
        data.status === 'Not Integrated' ||
        data.status === 'Failed'
          ? data.status
          : 'Failed';
      await updateSosAlertStatus(
        uid,
        alert.id,
        nextStatus,
        String(data.deliveryDetail || 'Retry could not confirm delivery.'),
        Number(data.notifiedContactsCount) || 0,
        alert.attemptCount + 1
      );
      await onRefresh();
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('sos.title')}</h1>
        <p className="text-sm text-slate-600 mt-1">{t('sos.subtitle')}</p>
      </div>

      {/* Unblocked direct 112 calling banner */}
      <div className="bg-red-600 text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold">{t('sos.directCallTitle')}</h2>
          <p className="text-xs text-red-100 leading-relaxed max-w-xl">
            {t('sos.directCallDesc')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <a
            href="tel:112"
            className="inline-flex items-center gap-2 px-5 py-3 bg-white text-red-700 text-sm font-bold rounded-xl hover:bg-red-50 transition-colors whitespace-nowrap"
          >
            <PhoneCall className="w-4 h-4" />
            {t('common.call112')}
          </a>
          {treatmentHospital?.phone && (
            <a
              href={`tel:${treatmentHospital.phone}`}
              className="inline-flex items-center gap-2 px-4 py-3 bg-red-700 text-white text-xs font-semibold border border-red-500 rounded-xl hover:bg-red-800 transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-4 h-4" />
              Hospital
            </a>
          )}
        </div>
      </div>

      {/* Dispatch trigger cards */}
      <div className="grid md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">{t('sos.triggerLive')}</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Prepares your patient ID, current GPS location, saved treatment hospital details, and consented medical summary after confirmation.
          </p>
          <button
            type="button"
            onClick={() => onOpenSos('live')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            <AlertTriangle className="w-4 h-4" />
            {t('sos.triggerLive')}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">{t('sos.triggerTest')}</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Safely test location capture, payload preparation, and delivery status logging. Clearly marked as Test Mode in your alert history.
          </p>
          <button
            type="button"
            onClick={() => onOpenSos('test')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            {t('sos.triggerTest')}
          </button>
        </div>
      </div>

      {/* Transparency notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{t('sos.honestyNotice')}</p>
      </div>

      {/* History */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">{t('sos.historyTitle')}</h2>

        {sosAlerts.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
            {t('common.noData')}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sosAlerts.map((alert) => {
              const statusCls =
                alert.status === 'Delivered'
                  ? 'text-emerald-700'
                  : alert.status === 'Not Integrated'
                  ? 'text-amber-700'
                  : 'text-red-700';
              return (
                <li key={alert.id} className="py-4 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {alert.mode === 'test' ? 'Test SOS' : 'Live SOS'}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className={`font-semibold ${statusCls}`}>{alert.status}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {t('sos.attempt')} #{alert.attemptCount}
                      </span>
                      {alert.createdAt && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500 tabular-nums">
                            {new Date(alert.createdAt.seconds * 1000).toLocaleString()}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {alert.mapUrl && (
                        <a
                          href={alert.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                        >
                          Map
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {alert.status === 'Failed' && (
                        <button
                          type="button"
                          disabled={retryingId === alert.id}
                          onClick={() => void handleRetry(alert)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                        >
                          {retryingId === alert.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3 h-3" />
                          )}
                          {t('common.retry')}
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {alert.hospitalName ? `${alert.hospitalName} — ` : ''}
                    {alert.deliveryDetail}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
