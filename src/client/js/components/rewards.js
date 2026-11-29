/**
 * "Điểm thưởng FITLife" card of the UI/UX Prototype (.mb-rewards): tier, points, discount and the
 * progress to the next tier. Used by the member dashboard and "Gói của tôi".
 * The page needs the elements #tier, #tier-sub, #tier-star, #tier-bar and #tier-note.
 *   loyalty = GET /members/me/loyalty -> { tier, discountPercent, loyaltyPoints, pointsYear, nextTier, pointsToNextTier }
 */
import { formatNumber } from '../utils/format.js';
import { t, hasKey } from '../i18n/index.js';

const tierKey = (tier) => (typeof tier === 'string' ? tier : tier?.tierName) || '';

export function tierLabel(tier) {
  const key = tierKey(tier).toUpperCase();
  return hasKey(`tiers.${key}`) ? t(`tiers.${key}`) : tierKey(tier) || '—';
}

export function renderRewards(loyalty) {
  const $ = (id) => document.getElementById(id);
  const points = loyalty.loyaltyPoints || 0;
  $('tier').textContent = tierLabel(loyalty.tier);
  $('tier-sub').textContent = t('member.home.tierSub', { points: formatNumber(points), discount: loyalty.discountPercent ?? 0 });
  $('tier-star').className = `rw-star ${tierKey(loyalty.tier).toLowerCase()}`;
  const toNext = loyalty.pointsToNextTier;
  const total = toNext ? points + toNext : points || 1;
  $('tier-bar').setAttribute('style', `width:${Math.min(100, Math.round((points / total) * 100))}%`);
  $('tier-note').textContent = loyalty.nextTier
    ? t('member.home.tierNext', { points: formatNumber(toNext), tier: tierLabel(loyalty.nextTier), year: loyalty.pointsYear ?? new Date().getFullYear() })
    : t('member.home.tierTop');
}
