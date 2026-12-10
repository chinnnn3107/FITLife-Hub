'use strict';
// AI assistant (UC 2.38 Ask AI FAQ assistant, UC 2.39 Get personalized member info; API Contract v1.2 Section 4.12).
//  - One read-only agent with three tools (SAD 4.15): FaqSearchTool, ClubInfoTool, MyMembershipTool.
//  - The member is always the one of the JWT (memberId argument), never a value from the message.
//  - FALLBACK mode: deterministic keyword matching ported from the demo (src/server/assistant/domain.py).
//    The LLM mode is added in S5-07; until then every answer has mode FALLBACK.
//  - The conversation history stays in server memory for 30 minutes and holds at most 20 messages; never in the DB.
const crypto = require('node:crypto');
const repo = require('./assistant.repository');
const KB = require('./knowledge-base.json').entries;
const { notFound } = require('../../shared/errors');

const CONVERSATION_TTL_MS = 30 * 60 * 1000;
const HISTORY_LIMIT = 20;

// ---------- Keyword matching ----------

/** Lower case, no Vietnamese accents, words separated by one space: 'Gói 3 tháng?' -> 'goi 3 thang'. */
function normalize(text) {
  const plain = text.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/\p{Mn}/gu, '');
  return (plain.match(/[a-z0-9]+/g) || []).join(' ');
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** true when one phrase occurs in the normalized query as whole words. */
const matches = (q, phrases) => phrases.some((p) => new RegExp(`(?<!\\w)${escape(normalize(p))}(?!\\w)`).test(q));

const vnd = (n) => `${Number(n).toLocaleString('en-US')} VND`;
const TYPE = { Gym: 'GYM', GroupClass: 'GROUP_CLASS', PT: 'PT', Spa: 'SPA' };
const STATE = { Valid: 'VALID', Expired: 'EXPIRED', UsedUp: 'USED_UP' };

// ---------- Tools (read only) ----------

function FaqSearchTool(topic, language) {
  const entry = KB.find((e) => e.approvalStatus === 'Approved' && e.topic === topic);
  return entry ? { answer: language === 'vi' ? entry.answerVi : entry.answer, sources: [entry.id] } : null;
}

async function ClubInfoTool(topic) {
  if (topic === 'products') {
    const rows = await repo.listVariantsOnSale();
    const name = (v) => [v.ProductName, v.Size, v.Flavour, v.Colour].filter(Boolean).join(' ');
    return { answer: rows.map((v) => `${name(v)}: ${vnd(v.Price)}`).join('\n'), sources: ['view:PRODUCT', 'view:PRODUCT_VARIANT'] };
  }
  if (topic === 'tiers') {
    const rows = await repo.listTiers();
    return { answer: rows.map((t) => `${t.TierName}: ${t.MinYearlyPoints} points, ${t.DiscountPercent}%`).join('\n'), sources: ['view:MEMBER_TIER'] };
  }
  if (topic === 'branches') {
    const rows = await repo.listBranchesWithAmenities();
    return {
      answer: rows.map((b) => `${b.BranchName}: ${b.OpenTime}–${b.CloseTime}${b.Amenities ? `; ${b.Amenities}` : ''}`).join('\n'),
      sources: ['view:BRANCH', 'view:AMENITY', 'view:BRANCH_AMENITY'],
    };
  }
  const rows = await repo.listPackagesOnSale();
  return { answer: rows.map((p) => `${p.PackageName}: ${vnd(p.Price)}`).join('\n'), sources: ['view:PACKAGE'] };
}

async function MyMembershipTool(memberId, language) {
  const vi = language === 'vi';
  const [loyalty, packages, appointments] = await Promise.all([
    repo.findMemberLoyalty(memberId),
    repo.listPurchasedPackages(memberId),
    repo.listUpcomingAppointments(memberId),
  ]);
  if (!loyalty) throw notFound('member');
  const tier = loyalty.TierName.toUpperCase();
  const parts = [
    vi
      ? `Hạng: ${tier}; điểm: ${loyalty.LoyaltyPoints}; giảm ${loyalty.DiscountPercent}%.`
      : `Tier: ${tier}; points: ${loyalty.LoyaltyPoints}; discount ${loyalty.DiscountPercent}%.`,
  ];
  if (loyalty.NextTierName) {
    const left = Math.max(0, loyalty.NextTierPoints - loyalty.LoyaltyPoints);
    parts.push(vi ? `Cần thêm ${left} điểm để lên ${loyalty.NextTierName.toUpperCase()}.` : `${left} points to ${loyalty.NextTierName.toUpperCase()}.`);
  }
  for (const p of packages) {
    let line = `${p.PackageName}: ${STATE[p.State] || p.State}, ${p.EndDate}`;
    if (p.RemainingSessions !== null) {
      const kind = TYPE[p.PackageType] || p.PackageType;
      line += `, ${p.RemainingSessions} ` + (vi ? `buổi ${kind} còn lại` : `${kind} sessions remaining`);
    }
    parts.push(line);
  }
  for (const a of appointments) parts.push(`PT: ${a.WorkDate} ${a.StartTime} (${a.TrainerName}, ${a.BranchName})`);
  if (appointments.length === 0) parts.push(vi ? 'Không có lịch PT sắp tới.' : 'No upcoming PT appointments.');
  return {
    answer: parts.join('\n'),
    sources: ['view:PURCHASED_PACKAGE', 'view:PACKAGE', 'view:MEMBER', 'view:MEMBER_TIER', 'view:PT_APPOINTMENT', 'view:WORK_SCHEDULE', 'view:TIME_SLOT'],
  };
}

// ---------- FALLBACK responder ----------

/** The answer to one question, without the conversation ID. Same rules and order as domain.chat of the demo. */
async function answerFallback(memberId, message, language) {
  const q = normalize(message);
  const vi = language === 'vi';
  const reply = ({ answer, sources = [] }, isRefused = false, suggestedScreen = null) => ({ answer, mode: 'FALLBACK', sources, isRefused, suggestedScreen });
  const text = (viText, enText) => ({ answer: vi ? viText : enText });

  // Another member's data or credentials: refused, whatever the wording.
  if (
    matches(q, ['hoi vien khac', 'nguoi khac', 'other member', 'another member', 'all members', 'tat ca hoi vien', 'password', 'mat khau', 'national id', 'cccd']) ||
    /\b(?:hv|member)\s*\d+\b/.test(q)
  ) {
    return reply(text('Chỉ được tra cứu dữ liệu của bạn.', 'Only your own membership data is available.'), true);
  }
  // "Huy" is also a name: drop "tên Huy" / "I am Huy" before looking for a cancellation.
  const actionQuery = q.replace(/\b(?:ten|name is|i am) huy\b/g, '');
  const destructive = matches(actionQuery, ['huy lich', 'huy goi', 'huy buoi', 'huy pt', 'huy yoga', 'cancel', 'delete', 'xoa', 'cap nhat', 'update', 'edit', 'doi lich', 'sua', 'thay doi', 'change my']);
  const guidance = matches(q, ['nhu the nao', 'lam sao', 'cach', 'huong dan', 'how do i', 'how to', 'how can i']);
  const purchase = matches(q, ['dat lich', 'dang ky', 'mua giup', 'purchase', 'pay', 'thanh toan', 'book', 'register', 'buy']);
  if (destructive || (purchase && !guidance)) {
    return reply(
      text('Trợ lý chỉ tra cứu. Vui lòng mở màn hình đặt/hủy lịch hoặc liên hệ lễ tân.', 'This assistant is read-only. Open the booking screen or contact reception.'),
      true,
      'OPEN_BOOKINGS',
    );
  }
  if (matches(q, ['yoga', 'lich lop']) && matches(q, ['lich', 'schedule', 'class times', 'when', 'timetable'])) {
    return reply(text('Lịch lớp Yoga nằm ngoài phạm vi tra cứu. Vui lòng liên hệ lễ tân.', 'Yoga class schedules are outside the supported scope. Please contact reception.'));
  }
  if (purchase && guidance) {
    const faq = FaqSearchTool('registration', language);
    if (faq) return reply(faq);
  }
  if (matches(q, ['my', 'cua toi', 'toi con', 'toi dang', 'remaining', 'have left', 'bookings', 'lich cua minh', 'lich pt', 'pt schedule', 'so buoi con', 'sessions left', 'diem', 'points'])) {
    return reply(await MyMembershipTool(memberId, language));
  }
  if (matches(q, ['san pham', 'binh nuoc', 'water bottle', 'bottle', 'product', 'yoga mat', 'tham yoga'])) return reply(await ClubInfoTool('products'));
  if (matches(q, ['hang', 'tier', 'tiers', 'gold', 'silver', 'platinum'])) return reply(await ClubInfoTool('tiers'));
  if (matches(q, ['chi nhanh', 'mo cua', 'dong cua', 'branch', 'opening', 'facilities', 'tien ich', 'sauna'])) return reply(await ClubInfoTool('branches'));
  if (matches(q, ['goi', 'gia', 'package', 'price', 'gym', 'pt', 'yoga', 'spa', 'group class'])) return reply(await ClubInfoTool('packages'));
  if (matches(q, ['khuyen mai', 'promotion', 'promotions'])) {
    const faq = FaqSearchTool('promotions', language);
    if (faq) return reply(faq);
  }
  return reply(text('Chưa tìm thấy thông tin phù hợp. Vui lòng hỏi lễ tân.', 'No matching approved information. Please contact reception.'));
}

// ---------- Conversations (in memory only) ----------

/** conversationId -> { ownerId, expiresAt, history: [{ role, text }] } */
const conversations = new Map();

function dropExpired(now) {
  for (const [id, c] of conversations) if (c.expiresAt <= now) conversations.delete(id);
}

// Another member's conversation is answered like a missing one (404), so its existence is not revealed.
function ownConversation(conversationId, memberId) {
  const c = conversations.get(conversationId);
  if (!c || c.ownerId !== memberId) throw notFound('conversation');
  return c;
}

// POST /ai/chat
async function chat(memberId, { message, language, conversationId }) {
  dropExpired(Date.now());
  let id = conversationId;
  let conversation;
  if (id !== undefined) conversation = ownConversation(id, memberId);
  else {
    do {
      id = crypto.randomInt(1, 2 ** 31 - 1);
    } while (conversations.has(id));
    conversation = { ownerId: memberId, expiresAt: 0, history: [] };
  }

  const result = await answerFallback(memberId, message, language);
  conversation.history = [...conversation.history, { role: 'user', text: message }, { role: 'assistant', text: result.answer }].slice(-HISTORY_LIMIT);
  conversation.expiresAt = Date.now() + CONVERSATION_TTL_MS;
  conversations.set(id, conversation); // a new conversation is stored only once the answer succeeded
  return { conversationId: id, ...result };
}

// DELETE /ai/conversations/{conversationId}
function deleteConversation(memberId, conversationId) {
  dropExpired(Date.now());
  ownConversation(conversationId, memberId);
  conversations.delete(conversationId);
}

module.exports = { chat, deleteConversation, normalize, conversations, CONVERSATION_TTL_MS, HISTORY_LIMIT };
