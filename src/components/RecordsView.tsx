import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Upload,
  Eye,
  Download,
  Trash2,
  Edit3,
  X,
  Loader2,
  ShieldCheck,
  Search,
} from 'lucide-react';
import {
  addHealthRecord,
  updateHealthRecord,
  deleteHealthRecord,
  updatePatientProfile,
  getAuthHeaders,
} from '../lib/patientService';
import type { HealthRecord, PatientProfile, RecordCategory } from '../types';

interface RecordsViewProps {
  uid: string;
  profile: PatientProfile;
  records: HealthRecord[];
  onRefresh: () => Promise<void>;
}

const CATEGORIES: RecordCategory[] = [
  'medical_report',
  'lab_report',
  'hospital_visit',
  'treatment_history',
  'medication',
  'prescription',
  'other',
];

export function RecordsView({ uid, profile, records, onRefresh }: RecordsViewProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'documents' | 'profile'>('documents');
  const [filterCat, setFilterCat] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Record form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RecordCategory>('medical_report');
  const [recordDate, setRecordDate] = useState(new Date().toISOString().slice(0, 10));
  const [hospitalName, setHospitalName] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [notes, setNotes] = useState('');
  const [consentToShare, setConsentToShare] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [savingRecord, setSavingRecord] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);

  // Preview modal state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('');
  const [previewName, setPreviewName] = useState<string>('');

  // Medical profile state
  const [phone, setPhone] = useState(profile.phone || '');
  const [dob, setDob] = useState(profile.dateOfBirth || '');
  const [gender, setGender] = useState(profile.gender || '');
  const [bloodGroup, setBloodGroup] = useState(profile.bloodGroup || '');
  const [conditions, setConditions] = useState(profile.existingConditions || '');
  const [allergies, setAllergies] = useState(profile.allergies || '');
  const [medications, setMedications] = useState(profile.currentMedications || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('medical_report');
    setRecordDate(new Date().toISOString().slice(0, 10));
    setHospitalName('');
    setDoctorName('');
    setNotes('');
    setConsentToShare(false);
    setFile(null);
  };

  const startEdit = (rec: HealthRecord) => {
    setEditingId(rec.id);
    setTitle(rec.title);
    setCategory(rec.category);
    setRecordDate(rec.recordDate);
    setHospitalName(rec.hospitalName || '');
    setDoctorName(rec.doctorName || '');
    setNotes(rec.notes || '');
    setConsentToShare(rec.consentToShare);
    setFile(null);
    setActiveTab('documents');
  };

  const handleSaveRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setRecordError(null);
    setSavingRecord(true);
    try {
      let fileMeta: { fileId?: string; fileName?: string; mimeType?: string; fileSize?: number } = {};
      if (file) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error('File must be 10 MB or smaller.');
        }
        const headers = await getAuthHeaders();
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/records/upload', {
          method: 'POST',
          headers,
          body: formData,
        });
        const uploaded = await res.json();
        if (!res.ok) throw new Error(uploaded.error || 'File upload failed');
        fileMeta = {
          fileId: uploaded.fileId,
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          fileSize: uploaded.fileSize,
        };
      }

      if (editingId) {
        await updateHealthRecord(uid, editingId, {
          title,
          category,
          recordDate,
          hospitalName,
          doctorName,
          notes,
          consentToShare,
          ...fileMeta,
        });
      } else {
        await addHealthRecord(uid, {
          title,
          category,
          recordDate,
          hospitalName,
          doctorName,
          notes,
          consentToShare,
          ...fileMeta,
        });
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : 'Unable to save health record.');
    } finally {
      setSavingRecord(false);
    }
  };

  const fetchProtectedBlob = async (fileId: string): Promise<{ url: string; mime: string }> => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/records/file/${encodeURIComponent(fileId)}`, { headers });
    if (!res.ok) throw new Error('Could not retrieve file.');
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), mime: blob.type || 'application/octet-stream' };
  };

  const handleViewFile = async (rec: HealthRecord) => {
    if (!rec.fileId) return;
    setRecordError(null);
    try {
      const { url, mime } = await fetchProtectedBlob(rec.fileId);
      setPreviewUrl(url);
      setPreviewMime(mime);
      setPreviewName(rec.fileName || rec.title);
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : 'Unable to preview attachment.');
    }
  };

  const handleDownloadFile = async (rec: HealthRecord) => {
    if (!rec.fileId) return;
    setRecordError(null);
    try {
      const { url } = await fetchProtectedBlob(rec.fileId);
      const a = document.createElement('a');
      a.href = url;
      a.download = rec.fileName || `${rec.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : 'Unable to download attachment.');
    }
  };

  const handleDeleteRecord = async (rec: HealthRecord) => {
    setRecordError(null);
    try {
      if (rec.fileId) {
        const headers = await getAuthHeaders();
        await fetch(`/api/records/file/${encodeURIComponent(rec.fileId)}`, {
          method: 'DELETE',
          headers,
        });
      }
      await deleteHealthRecord(uid, rec.id);
      if (editingId === rec.id) resetForm();
      await onRefresh();
    } catch {
      setRecordError('Unable to delete record.');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSaved(false);
    try {
      await updatePatientProfile(uid, {
        phone: phone.trim(),
        dateOfBirth: dob.trim(),
        gender: gender.trim(),
        bloodGroup: bloodGroup.trim(),
        existingConditions: conditions.trim(),
        allergies: allergies.trim(),
        currentMedications: medications.trim(),
      });
      setProfileSaved(true);
      await onRefresh();
    } finally {
      setSavingProfile(false);
    }
  };

  const filteredRecords = records.filter((rec) => {
    const matchCat = filterCat === 'all' || rec.category === filterCat;
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      rec.title.toLowerCase().includes(q) ||
      (rec.hospitalName || '').toLowerCase().includes(q) ||
      (rec.doctorName || '').toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('records.title')}</h1>
          <p className="text-sm text-slate-600 mt-1">{t('records.subtitle')}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'documents'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('records.documentsTab')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'profile'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('records.profileTab')}
          </button>
        </div>
      </div>

      {/* Privacy notice */}
      <div className="bg-teal-50/70 border border-teal-200/80 rounded-xl p-4 flex items-start gap-3 text-xs text-teal-950">
        <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
        <p className="leading-relaxed">{t('records.noSharingNote')}</p>
      </div>

      {activeTab === 'documents' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Add/Edit form */}
          <form
            onSubmit={handleSaveRecord}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                {editingId ? t('records.editRecord') : t('records.addRecord')}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              )}
            </div>

            {recordError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {recordError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('records.recordTitle')}
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Complete Blood Count Lab Report"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('records.category')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as RecordCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`records.cat_${cat}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('records.date')}
                </label>
                <input
                  type="date"
                  required
                  value={recordDate}
                  onChange={(e) => setRecordDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('records.hospitalName')}
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('records.doctorName')}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('records.notes')}
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('records.attachment')}
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 hover:border-[#0F766E] cursor-pointer bg-slate-50">
                <Upload className="w-4 h-4 text-[#0F766E]" />
                <span className="truncate">{file ? file.name : 'Choose PDF, JPEG, PNG, or WebP'}</span>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={consentToShare}
                onChange={(e) => setConsentToShare(e.target.checked)}
                className="w-4 h-4 accent-[#0F766E] mt-0.5 shrink-0"
              />
              <span>{t('records.consentShare')}</span>
            </label>

            <button
              type="submit"
              disabled={savingRecord}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {savingRecord && <Loader2 className="w-4 h-4 animate-spin" />}
              {savingRecord ? t('common.saving') : t('common.save')}
            </button>
          </form>

          {/* Records list */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('common.search')}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">{t('records.filterAll')}</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`records.cat_${cat}`)}
                  </option>
                ))}
              </select>
            </div>

            {filteredRecords.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
                <FileText className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                <p className="text-xs text-slate-500">{t('common.noData')}</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => (
                  <li key={rec.id} className="py-4 space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{rec.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {t(`records.cat_${rec.category}`)} · {rec.recordDate}
                          {rec.hospitalName ? ` · ${rec.hospitalName}` : ''}
                          {rec.doctorName ? ` · ${rec.doctorName}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(rec)}
                          aria-label={t('common.edit')}
                          className="p-2 text-slate-400 hover:text-[#0F766E] rounded-lg hover:bg-teal-50 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRecord(rec)}
                          aria-label={t('common.delete')}
                          className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {rec.notes && <p className="text-xs text-slate-600 leading-relaxed">{rec.notes}</p>}

                    <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                      {rec.fileId && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleViewFile(rec)}
                            className="inline-flex items-center gap-1 font-medium text-[#0F766E] hover:underline cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {t('common.view')} ({rec.fileName || 'File'})
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadFile(rec)}
                            className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {t('common.download')}
                          </button>
                        </>
                      )}
                      <span className="text-slate-400">
                        {rec.consentToShare ? 'SOS share consented' : 'Private only'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        /* Medical Profile form */
        <form
          onSubmit={handleSaveProfile}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-5"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('records.phone')}
              </label>
              <input
                type="tel"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('records.bloodGroup')}
              </label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">—</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('records.dob')}
              </label>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('records.gender')}
              </label>
              <input
                type="text"
                maxLength={40}
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('records.conditions')}
            </label>
            <textarea
              rows={2}
              maxLength={1500}
              value={conditions}
              onChange={(e) => setConditions(e.target.value)}
              placeholder="e.g., Hypertension, Type 2 Diabetes"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('records.allergies')}
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              placeholder="e.g., Penicillin, peanuts"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('records.medications')}
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={medications}
              onChange={(e) => setMedications(e.target.value)}
              placeholder="e.g., Metformin 500mg morning & evening (prescribed by Dr. ...)"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1">{t('records.medicationsHint')}</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('records.saveProfile')}
            </button>
            {profileSaved && (
              <span className="text-xs font-medium text-emerald-700">{t('common.saved')}</span>
            )}
          </div>
        </form>
      )}

      {/* Secure Attachment Preview Modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">{previewName}</p>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                aria-label={t('common.close')}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[400px]">
              {previewMime.startsWith('image/') ? (
                <img
                  src={previewUrl}
                  alt={previewName}
                  className="max-w-full max-h-[75vh] object-contain rounded"
                />
              ) : (
                <iframe
                  src={previewUrl}
                  title={previewName}
                  className="w-full h-[75vh] bg-white rounded border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
