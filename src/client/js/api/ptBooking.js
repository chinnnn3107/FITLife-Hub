/**
 * PT booking calls (API Contract v1.2, Tables 14, 15 and 17) used by:
 *   pages/member/book-pt.html, pages/member/bookings.html, pages/staff/sessions.html
 * A PT package has no assigned PT: the member books any working PT for each session (PKG-07, PT-01).
 */
import { api } from './apiClient.js';
import { API_BASE_URL } from '../config.js';
import { getToken } from '../core/session.js';

function planFileUrl(planUrl) {
  return API_BASE_URL.replace(/\/+$/, '') + planUrl.replace(/^\/api\/v1/, '');
}

export const ptBooking = {
  /** The member's PT packages (all states). */
  myPtPackages: () => api.get('/members/me/purchased-packages', { query: { packageType: 'PT', pageSize: 100 } }),

  /** { weekCount, dayCount, isWeekLimitReached, isDayLimitReached, hasTrainingPlan, slots: [{ workScheduleId, trainer, branch, timeSlot }] } */
  availableSlots: (purchasedPackageId, query) => api.get(`/purchased-packages/${purchasedPackageId}/available-slots`, { query }),

  timeSlots: () => api.get('/time-slots'),
  branches: () => api.get('/branches', { auth: false }),

  book: (body) => api.post('/pt-appointments', { body }),
  /** Returns { data, meta }. */
  listAppointments: (query) => api.get('/pt-appointments', { query, raw: true }),
  cancel: (id) => api.post(`/pt-appointments/${id}/cancel`),
  /** absentParty: MEMBER (NoShow, the session is lost) or PT (cancelled, the session is returned). */
  recordAbsence: (id, absentParty) => api.post(`/pt-appointments/${id}/absence`, { body: { absentParty } }),
  complete: (id, note) => api.post(`/pt-appointments/${id}/complete`, { body: note ? { note } : {} }),
  rate: (id, rating) => api.post(`/pt-appointments/${id}/rating`, { body: { rating } }),

  /** Booking requests when no PT is free (UC 2.47). */
  createRequest: (body) => api.post('/pt-booking-requests', { body }),
  /** Returns { data, meta }. */
  listRequests: (query) => api.get('/pt-booking-requests', { query, raw: true }),
  closeRequest: (id) => api.post(`/pt-booking-requests/${id}/close`),

  /** One purchased package: { purchasedPackageId, member, package: { packageName }, hasTrainingPlan, ... }. */
  purchasedPackage: (purchasedPackageId) => api.get(`/purchased-packages/${purchasedPackageId}`),

  /** Training plan and session notes of a PT package (UC 2.49, PT-10): { planUrl, sessionNotes }. */
  trainingPlan: (purchasedPackageId) => api.get(`/purchased-packages/${purchasedPackageId}/training-plan`),
  uploadTrainingPlan(purchasedPackageId, file) {
    const body = new FormData();
    body.append('file', file);
    return api.put(`/purchased-packages/${purchasedPackageId}/training-plan`, { body });
  },

  /** { size, uploadedAt } of the stored plan PDF, read from the response headers; null when it cannot be read. */
  async trainingPlanInfo(planUrl) {
    try {
      const response = await fetch(planFileUrl(planUrl), { method: 'HEAD', headers: { Authorization: `Bearer ${getToken()}` } });
      if (!response.ok) return null;
      return { size: Number(response.headers.get('Content-Length')), uploadedAt: response.headers.get('Last-Modified') };
    } catch {
      return null;
    }
  },

  /** Opens the plan PDF in a new tab. The file is private, so it is fetched with the login token. */
  async openTrainingPlan(planUrl) {
    const response = await fetch(planFileUrl(planUrl), { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const url = URL.createObjectURL(await response.blob());
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};
