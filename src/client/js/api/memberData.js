/**
 * Member profile, body measurement and member tier calls (API Contract v1.2, Sections 4.3, 4.14 and Table 21) used by:
 *   pages/member/profile.html, pages/member/progress.html, pages/staff/body-measurements.html, pages/management/member-tiers.html
 */
import { api } from './apiClient.js';

export const memberData = {
  /** { memberId, fullName, phoneNumber, nationalId, gender, dateOfBirth, email, registeredDate, tier: { tierId, tierName, tierRank }, accountStatus }. id: a member id or 'me'. */
  getMember: (id = 'me') => api.get(`/members/${id}`),
  /** A Member sends phoneNumber and / or email only (403 for the other fields). 409 DUPLICATE_VALUE with details [{ field }]. */
  updateMember: (id, body) => api.patch(`/members/${id}`, { body }),
  /** Staff search (Receptionist, Branch Manager, Admin): returns { data, meta } with [{ memberId, fullName, phoneNumber, accountStatus, tier }]. */
  findMembers: (query) => api.get('/members', { query, raw: true }),

  /** [{ measureDate, weight, height, waistSize, bodyFatPercent, muscleMass, bmi, changeSinceFirst }], oldest first. query: from, to ('yyyy-MM-dd'). */
  measurements: (id, query) => api.get(`/members/${id}/body-measurements`, { query }),
  /** Receptionist: the measurement of today. body: { weight, height, waistSize?, bodyFatPercent?, muscleMass? }. 409 ALREADY_MEASURED_TODAY. */
  recordMeasurement: (id, body) => api.post(`/members/${id}/body-measurements`, { body }),
  /** Receptionist: correct the values of one day; the date and the member never change. */
  correctMeasurement: (id, measureDate, body) => api.patch(`/members/${id}/body-measurements/${measureDate}`, { body }),

  /** [{ tierId, tierName, tierRank, minYearlyPoints, discountPercent, memberCount }]. */
  tiers: () => api.get('/member-tiers'),
  /** Admin. body: { tierName, tierRank, minYearlyPoints, discountPercent }. 409 DUPLICATE_VALUE, 422 for a wrong order. */
  createTier: (body) => api.post('/member-tiers', { body }),
  updateTier: (id, body) => api.patch(`/member-tiers/${id}`, { body }),
  /** 409 TIER_HAS_MEMBERS while members are on the tier. */
  deleteTier: (id) => api.delete(`/member-tiers/${id}`),
};
