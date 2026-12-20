import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  PatientProfile,
  EmergencyContact,
  SavedHospital,
  HealthRecord,
  HealthCheckIn,
  SosAlert,
  AssistantMessage,
  SosStatus,
} from '../types';

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

function generatePatientCode(uid: string): string {
  const suffix = uid.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
  return `HG-${suffix}`;
}

export async function loadOrCreatePatientProfile(
  uid: string,
  displayName: string,
  email: string
): Promise<PatientProfile> {
  const ref = doc(db, 'patients', uid);
  const path = `patients/${uid}`;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as PatientProfile;
    }
    const newProfile: PatientProfile = {
      ownerId: uid,
      patientCode: generatePatientCode(uid),
      displayName: (displayName || email.split('@')[0] || 'Patient').slice(0, 120),
      email: email.slice(0, 180),
      phone: '',
      dateOfBirth: '',
      gender: '',
      bloodGroup: '',
      preferredLanguage: 'en',
      autoDetectLanguage: true,
      existingConditions: '',
      allergies: '',
      currentMedications: '',
      consentShareMedicalInSos: false,
      consentNotifyContactsInSos: true,
    };
    await setDoc(ref, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePatientProfile(
  uid: string,
  patch: Partial<
    Omit<PatientProfile, 'ownerId' | 'patientCode' | 'createdAt' | 'updatedAt'>
  >
): Promise<void> {
  const path = `patients/${uid}`;
  try {
    await updateDoc(doc(db, 'patients', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listEmergencyContacts(uid: string): Promise<EmergencyContact[]> {
  const path = `patients/${uid}/emergencyContacts`;
  try {
    const q = query(
      collection(db, 'patients', uid, 'emergencyContacts'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyContact, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addEmergencyContact(
  uid: string,
  input: Omit<EmergencyContact, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = `patients/${uid}/emergencyContacts`;
  try {
    const ref = await addDoc(collection(db, 'patients', uid, 'emergencyContacts'), {
      ownerId: uid,
      name: input.name.trim().slice(0, 120),
      relationship: input.relationship.trim().slice(0, 60),
      phone: input.phone.trim().slice(0, 40),
      email: (input.email || '').trim().slice(0, 180),
      notifyOnSos: Boolean(input.notifyOnSos),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEmergencyContact(
  uid: string,
  id: string,
  input: Partial<Omit<EmergencyContact, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `patients/${uid}/emergencyContacts/${id}`;
  try {
    await updateDoc(doc(db, 'patients', uid, 'emergencyContacts', id), {
      ...input,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEmergencyContact(uid: string, id: string): Promise<void> {
  const path = `patients/${uid}/emergencyContacts/${id}`;
  try {
    await deleteDoc(doc(db, 'patients', uid, 'emergencyContacts', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listSavedHospitals(uid: string): Promise<SavedHospital[]> {
  const path = `patients/${uid}/savedHospitals`;
  try {
    const q = query(
      collection(db, 'patients', uid, 'savedHospitals'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedHospital, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveHospital(
  uid: string,
  input: Omit<SavedHospital, 'id' | 'ownerId' | 'healthGuardianIntegrated' | 'createdAt' | 'updatedAt'>,
  existingHospitals: SavedHospital[]
): Promise<string> {
  const path = `patients/${uid}/savedHospitals`;
  try {
    // If setting as treatment hospital, clear existing treatment flag first via batch
    if (input.isTreatmentHospital) {
      const batch = writeBatch(db);
      for (const h of existingHospitals) {
        if (h.isTreatmentHospital) {
          batch.update(doc(db, 'patients', uid, 'savedHospitals', h.id), {
            isTreatmentHospital: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
      const newRef = doc(collection(db, 'patients', uid, 'savedHospitals'));
      batch.set(newRef, {
        ownerId: uid,
        placeId: (input.placeId || '').slice(0, 200),
        name: input.name.trim().slice(0, 200),
        address: input.address.trim().slice(0, 400),
        phone: (input.phone || '').trim().slice(0, 60),
        ...(typeof input.lat === 'number' ? { lat: input.lat } : {}),
        ...(typeof input.lng === 'number' ? { lng: input.lng } : {}),
        services: (input.services || '').slice(0, 500),
        emergencyDept: (input.emergencyDept || '').slice(0, 120),
        sourceType: input.sourceType,
        isTreatmentHospital: true,
        isFavorite: Boolean(input.isFavorite),
        treatingDoctorName: (input.treatingDoctorName || '').slice(0, 120),
        treatingDoctorSpecialty: (input.treatingDoctorSpecialty || '').slice(0, 120),
        treatingDoctorPhone: (input.treatingDoctorPhone || '').slice(0, 60),
        patientNotes: (input.patientNotes || '').slice(0, 600),
        healthGuardianIntegrated: false,
        googleMapsUri: (input.googleMapsUri || '').slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return newRef.id;
    }

    const ref = await addDoc(collection(db, 'patients', uid, 'savedHospitals'), {
      ownerId: uid,
      placeId: (input.placeId || '').slice(0, 200),
      name: input.name.trim().slice(0, 200),
      address: input.address.trim().slice(0, 400),
      phone: (input.phone || '').trim().slice(0, 60),
      ...(typeof input.lat === 'number' ? { lat: input.lat } : {}),
      ...(typeof input.lng === 'number' ? { lng: input.lng } : {}),
      services: (input.services || '').slice(0, 500),
      emergencyDept: (input.emergencyDept || '').slice(0, 120),
      sourceType: input.sourceType,
      isTreatmentHospital: false,
      isFavorite: Boolean(input.isFavorite),
      treatingDoctorName: (input.treatingDoctorName || '').slice(0, 120),
      treatingDoctorSpecialty: (input.treatingDoctorSpecialty || '').slice(0, 120),
      treatingDoctorPhone: (input.treatingDoctorPhone || '').slice(0, 60),
      patientNotes: (input.patientNotes || '').slice(0, 600),
      healthGuardianIntegrated: false,
      googleMapsUri: (input.googleMapsUri || '').slice(0, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSavedHospital(
  uid: string,
  id: string,
  patch: Partial<
    Pick<
      SavedHospital,
      | 'name'
      | 'address'
      | 'phone'
      | 'services'
      | 'emergencyDept'
      | 'isTreatmentHospital'
      | 'isFavorite'
      | 'treatingDoctorName'
      | 'treatingDoctorSpecialty'
      | 'treatingDoctorPhone'
      | 'patientNotes'
    >
  >,
  existingHospitals?: SavedHospital[]
): Promise<void> {
  const path = `patients/${uid}/savedHospitals/${id}`;
  try {
    if (patch.isTreatmentHospital && existingHospitals) {
      const batch = writeBatch(db);
      for (const h of existingHospitals) {
        if (h.isTreatmentHospital && h.id !== id) {
          batch.update(doc(db, 'patients', uid, 'savedHospitals', h.id), {
            isTreatmentHospital: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.update(doc(db, 'patients', uid, 'savedHospitals', id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }
    await updateDoc(doc(db, 'patients', uid, 'savedHospitals', id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedHospital(uid: string, id: string): Promise<void> {
  const path = `patients/${uid}/savedHospitals/${id}`;
  try {
    await deleteDoc(doc(db, 'patients', uid, 'savedHospitals', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listHealthRecords(uid: string): Promise<HealthRecord[]> {
  const path = `patients/${uid}/healthRecords`;
  try {
    const q = query(
      collection(db, 'patients', uid, 'healthRecords'),
      where('ownerId', '==', uid),
      orderBy('recordDate', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HealthRecord, 'id'>) }));
  } catch {
    // Fallback without orderBy if composite index isn't created yet
    try {
      const qFallback = query(
        collection(db, 'patients', uid, 'healthRecords'),
        where('ownerId', '==', uid),
        limit(100)
      );
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<HealthRecord, 'id'>) }))
        .sort((a, b) => (b.recordDate || '').localeCompare(a.recordDate || ''));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
}

export async function addHealthRecord(
  uid: string,
  input: Omit<HealthRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = `patients/${uid}/healthRecords`;
  try {
    const ref = await addDoc(collection(db, 'patients', uid, 'healthRecords'), {
      ownerId: uid,
      title: input.title.trim().slice(0, 200),
      category: input.category,
      recordDate: input.recordDate.slice(0, 30),
      hospitalName: (input.hospitalName || '').trim().slice(0, 200),
      doctorName: (input.doctorName || '').trim().slice(0, 120),
      notes: (input.notes || '').trim().slice(0, 2000),
      ...(input.fileId ? { fileId: input.fileId.slice(0, 120) } : {}),
      ...(input.fileName ? { fileName: input.fileName.slice(0, 240) } : {}),
      ...(input.mimeType ? { mimeType: input.mimeType.slice(0, 100) } : {}),
      ...(typeof input.fileSize === 'number' ? { fileSize: input.fileSize } : {}),
      consentToShare: Boolean(input.consentToShare),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHealthRecord(
  uid: string,
  id: string,
  patch: Partial<Omit<HealthRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `patients/${uid}/healthRecords/${id}`;
  try {
    await updateDoc(doc(db, 'patients', uid, 'healthRecords', id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHealthRecord(uid: string, id: string): Promise<void> {
  const path = `patients/${uid}/healthRecords/${id}`;
  try {
    await deleteDoc(doc(db, 'patients', uid, 'healthRecords', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listCheckIns(uid: string): Promise<HealthCheckIn[]> {
  const path = `patients/${uid}/checkIns`;
  try {
    const q = query(
      collection(db, 'patients', uid, 'checkIns'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<HealthCheckIn, 'id'>) }))
      .sort((a, b) => (b.checkInDate || '').localeCompare(a.checkInDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addCheckIn(
  uid: string,
  input: Omit<HealthCheckIn, 'id' | 'ownerId' | 'createdAt'>
): Promise<string> {
  const path = `patients/${uid}/checkIns`;
  try {
    const ref = await addDoc(collection(db, 'patients', uid, 'checkIns'), {
      ownerId: uid,
      checkInDate: input.checkInDate.slice(0, 30),
      mood: input.mood.slice(0, 40),
      energyLevel: Number(input.energyLevel),
      ...(typeof input.sleepHours === 'number' && !Number.isNaN(input.sleepHours) ? { sleepHours: input.sleepHours } : {}),
      ...(typeof input.temperatureC === 'number' && !Number.isNaN(input.temperatureC) ? { temperatureC: input.temperatureC } : {}),
      ...(typeof input.heartRate === 'number' && !Number.isNaN(input.heartRate) ? { heartRate: input.heartRate } : {}),
      ...(typeof input.systolicBp === 'number' && !Number.isNaN(input.systolicBp) ? { systolicBp: input.systolicBp } : {}),
      ...(typeof input.diastolicBp === 'number' && !Number.isNaN(input.diastolicBp) ? { diastolicBp: input.diastolicBp } : {}),
      ...(typeof input.spo2 === 'number' && !Number.isNaN(input.spo2) ? { spo2: input.spo2 } : {}),
      symptoms: (input.symptoms || '').trim().slice(0, 800),
      notes: (input.notes || '').trim().slice(0, 1200),
      riskLevel: input.riskLevel,
      guidanceSummary: (input.guidanceSummary || '').slice(0, 600),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCheckIn(uid: string, id: string): Promise<void> {
  const path = `patients/${uid}/checkIns/${id}`;
  try {
    await deleteDoc(doc(db, 'patients', uid, 'checkIns', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listSosAlerts(uid: string): Promise<SosAlert[]> {
  const path = `patients/${uid}/sosAlerts`;
  try {
    const q = query(
      collection(db, 'patients', uid, 'sosAlerts'),
      where('ownerId', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SosAlert, 'id'>) }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSosAlertRecord(
  uid: string,
  input: Omit<SosAlert, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = `patients/${uid}/sosAlerts`;
  try {
    const ref = await addDoc(collection(db, 'patients', uid, 'sosAlerts'), {
      ownerId: uid,
      mode: input.mode,
      status: input.status,
      patientName: input.patientName.slice(0, 120),
      patientCode: input.patientCode.slice(0, 32),
      patientPhone: (input.patientPhone || '').slice(0, 40),
      ...(typeof input.lat === 'number' ? { lat: input.lat } : {}),
      ...(typeof input.lng === 'number' ? { lng: input.lng } : {}),
      ...(input.mapUrl ? { mapUrl: input.mapUrl.slice(0, 400) } : {}),
      hospitalName: (input.hospitalName || '').slice(0, 200),
      hospitalPhone: (input.hospitalPhone || '').slice(0, 60),
      hospitalIntegrated: Boolean(input.hospitalIntegrated),
      notifiedContactsCount: Number(input.notifiedContactsCount) || 0,
      sharedMedicalSummary: (input.sharedMedicalSummary || '').slice(0, 1500),
      deliveryDetail: (input.deliveryDetail || '').slice(0, 600),
      attemptCount: Number(input.attemptCount) || 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSosAlertStatus(
  uid: string,
  id: string,
  status: SosStatus,
  deliveryDetail: string,
  notifiedContactsCount: number,
  attemptCount: number
): Promise<void> {
  const path = `patients/${uid}/sosAlerts/${id}`;
  try {
    await updateDoc(doc(db, 'patients', uid, 'sosAlerts', id), {
      status,
      deliveryDetail: deliveryDetail.slice(0, 600),
      notifiedContactsCount,
      attemptCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAssistantMessages(uid: string): Promise<AssistantMessage[]> {
  const path = `patients/${uid}/assistantMessages`;
  try {
    const q = query(
      collection(db, 'patients', uid, 'assistantMessages'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AssistantMessage, 'id'>) }))
      .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAssistantMessage(
  uid: string,
  input: Omit<AssistantMessage, 'id' | 'ownerId' | 'createdAt'>
): Promise<string> {
  const path = `patients/${uid}/assistantMessages`;
  try {
    const ref = await addDoc(collection(db, 'patients', uid, 'assistantMessages'), {
      ownerId: uid,
      role: input.role,
      text: input.text.slice(0, 4000),
      detectedLanguage: (input.detectedLanguage || '').slice(0, 40),
      isUrgent: Boolean(input.isUrgent),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearAssistantMessages(uid: string, items: AssistantMessage[]): Promise<void> {
  const path = `patients/${uid}/assistantMessages`;
  try {
    const batch = writeBatch(db);
    for (const msg of items) {
      batch.delete(doc(db, 'patients', uid, 'assistantMessages', msg.id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
