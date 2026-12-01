import { apiRequest } from '@/services/api';

export interface BiometricStatusResponse {
  enrolled: boolean;
  isActive?: boolean;
  enrolledAt?: string;
  livenessVerified?: boolean;
  posesCaptured?: string[];
  captureDevice?: string;
  consentGiven?: boolean;
}

export async function getBiometricStatus(
  subjectType: 'STUDENT' | 'TEACHER',
  subjectId: string,
): Promise<BiometricStatusResponse> {
  const seg = subjectType === 'STUDENT' ? 'students' : 'teachers';
  return apiRequest<BiometricStatusResponse>(`/biometrics/${seg}/${subjectId}/status`);
}

export async function enrollBiometricVector(
  subjectType: 'STUDENT' | 'TEACHER',
  subjectId: string,
  payload: {
    embeddingVector: number[];
    consentGiven: boolean;
    captureDevice: string;
    livenessVerified: boolean;
    posesCaptured: string[];
  },
) {
  const seg = subjectType === 'STUDENT' ? 'students' : 'teachers';
  return apiRequest(`/biometrics/${seg}/${subjectId}/enroll`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteBiometricProfile(
  subjectType: 'STUDENT' | 'TEACHER',
  subjectId: string,
) {
  const seg = subjectType === 'STUDENT' ? 'students' : 'teachers';
  return apiRequest(`/biometrics/${seg}/${subjectId}`, { method: 'DELETE' });
}
