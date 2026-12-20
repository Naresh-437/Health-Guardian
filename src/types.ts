import type { Timestamp } from 'firebase/firestore';

export type NavSection =
  | 'dashboard'
  | 'assistant'
  | 'checkin'
  | 'hospitals'
  | 'records'
  | 'contacts'
  | 'sos'
  | 'settings';

export type RecordCategory =
  | 'medical_report'
  | 'lab_report'
  | 'hospital_visit'
  | 'treatment_history'
  | 'medication'
  | 'prescription'
  | 'other';

export type RiskLevel = 'low' | 'moderate' | 'high';

export type SosStatus = 'Pending' | 'Sent' | 'Delivered' | 'Failed' | 'Not Integrated';

export interface PatientProfile {
  ownerId: string;
  patientCode: string;
  displayName: string;
  email?: string;
  phone?: string;
  dateOfBirth?: string;
  gender?: string;
  bloodGroup?: string;
  preferredLanguage: string;
  autoDetectLanguage: boolean;
  existingConditions?: string;
  allergies?: string;
  currentMedications?: string;
  consentShareMedicalInSos: boolean;
  consentNotifyContactsInSos: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EmergencyContact {
  id: string;
  ownerId: string;
  name: string;
  relationship: string;
  phone: string;
  email?: string;
  notifyOnSos: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavedHospital {
  id: string;
  ownerId: string;
  placeId?: string;
  name: string;
  address: string;
  phone?: string;
  lat?: number;
  lng?: number;
  services?: string;
  emergencyDept?: string;
  sourceType: 'verified_google' | 'patient_entered';
  isTreatmentHospital: boolean;
  isFavorite: boolean;
  treatingDoctorName?: string;
  treatingDoctorSpecialty?: string;
  treatingDoctorPhone?: string;
  patientNotes?: string;
  healthGuardianIntegrated: boolean;
  googleMapsUri?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HealthRecord {
  id: string;
  ownerId: string;
  title: string;
  category: RecordCategory;
  recordDate: string;
  hospitalName?: string;
  doctorName?: string;
  notes?: string;
  fileId?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  consentToShare: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HealthCheckIn {
  id: string;
  ownerId: string;
  checkInDate: string;
  mood: string;
  energyLevel: number;
  sleepHours?: number;
  temperatureC?: number;
  heartRate?: number;
  systolicBp?: number;
  diastolicBp?: number;
  spo2?: number;
  symptoms?: string;
  notes?: string;
  riskLevel: RiskLevel;
  guidanceSummary?: string;
  createdAt?: Timestamp;
}

export interface SosAlert {
  id: string;
  ownerId: string;
  mode: 'live' | 'test';
  status: SosStatus;
  patientName: string;
  patientCode: string;
  patientPhone?: string;
  lat?: number;
  lng?: number;
  mapUrl?: string;
  hospitalName?: string;
  hospitalPhone?: string;
  hospitalIntegrated: boolean;
  notifiedContactsCount: number;
  sharedMedicalSummary?: string;
  deliveryDetail?: string;
  attemptCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AssistantMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  text: string;
  detectedLanguage?: string;
  isUrgent: boolean;
  createdAt?: Timestamp;
}

export interface NearbyHospitalResult {
  placeId: string;
  name: string;
  address: string;
  phone?: string;
  lat: number;
  lng: number;
  distanceKm?: number;
  rating?: number;
  openNow?: boolean;
  types: string[];
  googleMapsUri?: string;
}
