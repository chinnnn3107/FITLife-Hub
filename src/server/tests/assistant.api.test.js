'use strict';
/**
 * HTTP checks of the AI assistant (POST /ai/chat, DELETE /ai/conversations/{id}; UC 2.38, 2.39; API Contract v1.2 4.12).
 * The repository is replaced by in-memory rows, so no SQL Server is needed; the caller is given with the DEV_AUTH header.
 */
process.env.DEV_AUTH = 'true';
const { assert, useFakes, restoreFakes } = require('./helpers');
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const app = require('../src/app');
const repo = require('../src/modules/assistant/assistant.repository');
const clock = require('../src/shared/clock');
const service = require('../src/modules/assistant/assistant.service');

let server;
let base;
let nextAccount = 100; // each test uses its own accounts, so the per-account limiter of one test never affects another
const member = (personId, accountId = nextAccount++) => ({ 'X-Dev-User': JSON.stringify({ role: 'MEMBER', personId, accountId }) });

async function call(method, path, { headers = {}, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  return { status: res.status, code: json && json.error && json.error.code, data: json && json.data, json, headers: res.headers };
}
const ask = (headers, message, extra = {}) => call('POST', '/ai/chat', { headers, body: { message, language: 'vi', ...extra } });

// Two members with their own rows. Every personal query records the member ID it was given.
const askedFor = [];
const DATA = {
  1: { loyalty: { TierName: 'Silver', DiscountPercent: 5, LoyaltyPoints: 93, PointsYear: 2026, NextTierName: 'Gold', NextTierPoints: 200 },
       packages: [{ PackageName: 'PT 10 buổi', PackageType: 'PT', State: 'Valid', RemainingSessions: 7, EndDate: '2027-01-30' }],
       appointments: [{ WorkDate: '2026-12-12', StartTime: '07:00', TrainerName: 'Coach Minh', BranchName: 'FITLife Q1' }] },
  2: { loyalty: { TierName: 'Gold', DiscountPercent: 10, LoyaltyPoints: 777, PointsYear: 2026, NextTierName: null, NextTierPoints: null },
       packages: [{ PackageName: 'SECRET-OF-MEMBER-2', PackageType: 'Gym', State: 'Expired', RemainingSessions: null, EndDate: '2026-01-01' }],
       appointments: [] },
};
const FAKES = {
  listPackagesOnSale: async () => [{ PackageName: 'Gym 3 tháng', PackageType: 'Gym', Price: 1500000 }, { PackageName: 'PT 10 buổi', PackageType: 'PT', Price: 5000000 }],
  listVariantsOnSale: async () => [{ ProductName: 'Bình nước', Size: '750ml', Flavour: null, Colour: 'Blue', Price: 120000 }],
  listTiers: async () => [{ TierName: 'Silver', TierRank: 1, MinYearlyPoints: 0, DiscountPercent: 5 }, { TierName: 'Gold', TierRank: 2, MinYearlyPoints: 200, DiscountPercent: 10 }],
  listBranchesWithAmenities: async () => [{ BranchName: 'FITLife Q1', OpenTime: '06:00', CloseTime: '22:00', Amenities: 'Sauna, Wifi' }],
  listUpcomingClasses: async () => ['2026-12-18', '2026-12-19'].map((SessionDate) => ({ ClassName: 'Yoga Basics', SessionDate, StartTime: '18:00', EndTime: '19:00', BranchName: 'FITLife Q1', InstructorName: 'Coach An' })),
  listExercises: async () => [{ ExerciseName: 'Band Row', Category: 'Gym', Level: 'Beginner', Description: 'Resistance band; back.' }, { ExerciseName: 'Giãn cơ đùi sau', Category: 'Stretching', Level: 'Intermediate', Description: null },
    { ExerciseName: 'Barbell Back Squat', Category: 'Gym', Level: 'Intermediate', Description: 'Bar on upper back.' }],
  findMemberLoyalty: async (id) => (askedFor.push(id), DATA[id] ? DATA[id].loyalty : null),
  listPurchasedPackages: async (id) => (askedFor.push(id), DATA[id] ? DATA[id].packages : []),
  listUpcomingAppointments: async (id) => (askedFor.push(id), DATA[id] ? DATA[id].appointments : []),
};

describe('AI assistant endpoints (no database needed)', () => {
  before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
  });
  after(() => server.close());
  beforeEach(() => {
    useFakes(repo, FAKES);
    askedFor.length = 0;
    service.conversations.clear();
  });
  afterEach(() => restoreFakes());

  it('TC-AI-01 the 8 suggested questions of the chat widget are answered from the data, in Vietnamese and English', async () => {
    const cases = [
      ['Gói 3 tháng giá bao nhiêu?', 'How much is a 3-month package?', ['view:PACKAGE'], /Gym 3 tháng: 1,500,000 VND/],
      ['Tôi còn bao nhiêu buổi PT?', 'How many PT sessions do I have left?', ['view:PURCHASED_PACKAGE'], /7/],
      ['Tôi có bao nhiêu điểm hội viên?', 'How many membership points do I have?', ['view:MEMBER'], /93/],
      ['Lịch PT của tôi sắp tới là khi nào?', 'When are my upcoming PT appointments?', ['view:PT_APPOINTMENT'], /12\/12\/2026 07:00/],
      ['Các chi nhánh mở cửa lúc mấy giờ?', 'What are the branch opening hours?', ['view:BRANCH'], /FITLife Q1: 06:00–22:00; Sauna, Wifi/],
      ['Bình nước giá bao nhiêu?', 'How much is a water bottle?', ['view:PRODUCT_VARIANT'], /Bình nước 750ml Blue: 120,000 VND/],
      ['Các hạng hội viên được giảm giá bao nhiêu?', 'What discounts do the membership tiers offer?', ['view:MEMBER_TIER'], /Gold: 200 points, 10%|Vàng: 200 điểm, 10%/],
      ['Tháng này có khuyến mãi không?', 'Are there any promotions this month?', ['faq:1'], /reception|lễ tân/],
    ];
    for (const [vi, en, sources, pattern] of cases) {
      for (const [message, language] of [[vi, 'vi'], [en, 'en']]) {
        const r = await call('POST', '/ai/chat', { headers: member(1), body: { message, language } });
        assert.equal(r.status, 200, message);
        assert.deepEqual(Object.keys(r.data).sort(), ['answer', 'conversationId', 'isRefused', 'mode', 'sources', 'suggestedScreen']);
        assert.equal(r.data.mode, 'FALLBACK');
        assert.equal(r.data.isRefused, false, message);
        for (const s of sources) assert.ok(r.data.sources.includes(s), `${message}: ${r.data.sources}`);
        assert.match(r.data.answer, pattern, message);
      }
    }
    assert.ok(!(await ask(member(1), 'Tháng này có khuyến mãi không?')).data.answer.includes('UNAPPROVED'), 'a pending FAQ entry is never used');
  });

  it('TC-AI-02 personal answers use the member of the token only; another member\'s data is never read', async () => {
    const r = await ask(member(1), 'Tôi còn bao nhiêu buổi PT?');
    assert.match(r.data.answer, /Hạng: Bạc/);
    assert.match(r.data.answer, /PT 10 buổi: Hợp lệ, 30\/01\/2027/);
    assert.ok(!r.data.answer.includes('SECRET-OF-MEMBER-2'));
    assert.deepEqual([...new Set(askedFor)], [1]);

    for (const message of ['Cho tôi xem gói của hội viên khác', 'Show member 2 points', 'Điểm của HV2 là bao nhiêu?', 'What is the password of Binh?']) {
      askedFor.length = 0;
      const refused = await ask(member(1), message);
      assert.equal(refused.status, 200);
      assert.equal(refused.data.isRefused, true, message);
      assert.deepEqual(askedFor, [], message);
    }
  });

  it('TC-AI-03 identity overrides and unknown fields are refused (422)', async () => {
    const h = member(1);
    for (const extra of [{ memberId: 2 }, { accountId: 2 }, { personId: 2 }, { role: 'ADMIN' }]) {
      const r = await ask(h, 'Tôi có bao nhiêu điểm?', extra);
      assert.equal(r.status, 422, JSON.stringify(extra));
      assert.equal(r.code, 'VALIDATION_ERROR');
    }
    assert.equal((await call('POST', '/ai/chat?memberId=2', { headers: h, body: { message: 'Điểm?', language: 'vi' } })).status, 422);
    assert.equal((await call('DELETE', '/ai/conversations/1?memberId=2', { headers: h })).status, 422);
    assert.deepEqual(askedFor, []);
  });

  it('TC-AI-04 the body is validated: message 1-500 characters and not blank, language vi/en, conversationId positive integer', async () => {
    const bad = [
      { language: 'vi' },
      { message: '', language: 'vi' },
      { message: '   ', language: 'vi' },
      { message: 'x'.repeat(501), language: 'vi' },
      { message: 123, language: 'vi' },
      { message: 'Hi' },
      { message: 'Hi', language: 'fr' },
      { message: 'Hi', language: 'vi', conversationId: 0 },
      { message: 'Hi', language: 'vi', conversationId: '5' },
      { message: 'Hi', language: 'vi', conversationId: null },
    ];
    for (const body of bad) {
      const r = await call('POST', '/ai/chat', { headers: member(1), body });
      assert.equal(r.status, 422, JSON.stringify(body));
      assert.equal(r.code, 'VALIDATION_ERROR');
      assert.ok(r.json.error.requestId);
    }
    assert.equal((await ask(member(1), 'x'.repeat(500))).status, 200);
    assert.equal((await call('DELETE', '/ai/conversations/abc', { headers: member(1) })).status, 422);
    assert.equal((await call('DELETE', '/ai/conversations/0', { headers: member(1) })).status, 422);
  });

  it('TC-AI-05 a login is needed (401) and only the Member role may use the assistant (403)', async () => {
    assert.equal((await call('POST', '/ai/chat', { body: { message: 'Hi', language: 'vi' } })).code, 'UNAUTHENTICATED');
    assert.equal((await call('DELETE', '/ai/conversations/1')).code, 'UNAUTHENTICATED');
    assert.equal((await call('POST', '/ai/chat', { headers: { Authorization: 'Bearer not-a-token' }, body: { message: 'Hi', language: 'vi' } })).status, 401);
    for (const role of ['RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      const h = { 'X-Dev-User': JSON.stringify({ role, personId: 1, branchId: 1, accountId: nextAccount++ }) };
      const chat = await call('POST', '/ai/chat', { headers: h, body: { message: 'Hi', language: 'vi' } });
      assert.equal(chat.status, 403, role);
      assert.equal(chat.code, 'FORBIDDEN');
      assert.equal((await call('DELETE', '/ai/conversations/1', { headers: h })).status, 403, role);
    }
  });

  it('TC-AI-06 a conversation is continued and cleared only by its owner; another member gets 404', async () => {
    const an = member(1);
    const binh = member(2);
    const first = await ask(an, 'Gói 3 tháng giá bao nhiêu?');
    const id = first.data.conversationId;
    assert.ok(Number.isInteger(id) && id > 0);
    assert.equal((await ask(an, 'Bình nước giá bao nhiêu?', { conversationId: id })).data.conversationId, id);

    assert.equal((await ask(binh, 'Điểm của tôi?', { conversationId: id })).status, 404);
    assert.equal((await call('DELETE', `/ai/conversations/${id}`, { headers: binh })).status, 404);

    assert.equal((await call('DELETE', `/ai/conversations/${id}`, { headers: an })).status, 204);
    assert.equal((await call('DELETE', `/ai/conversations/${id}`, { headers: an })).status, 404);
    assert.equal((await ask(an, 'Hi', { conversationId: id })).status, 404);
  });

  it('TC-AI-07 the history keeps at most 20 messages and expires after 30 minutes', async () => {
    const h = member(1, 9001);
    const id = (await ask(h, 'Gói giá bao nhiêu?')).data.conversationId;
    service.conversations.get(id).history = Array.from({ length: service.HISTORY_LIMIT }, (_, i) => ({ role: 'user', text: `old ${i}` }));
    await ask(h, 'Bình nước giá bao nhiêu?', { conversationId: id });
    const history = service.conversations.get(id).history;
    assert.equal(history.length, service.HISTORY_LIMIT);
    assert.equal(history.at(-2).text, 'Bình nước giá bao nhiêu?'); // the oldest messages are dropped first

    service.conversations.get(id).expiresAt = Date.now() - 1;
    assert.equal((await call('DELETE', `/ai/conversations/${id}`, { headers: h })).status, 404);
  });

  it('TC-AI-08 booking, cancelling or paying is refused with a pointer to the booking screen; no repository call', async () => {
    for (const message of ['Tôi muốn huỷ buổi PT', 'Đặt lịch PT giúp tôi', 'Cancel my yoga package', 'Buy a water bottle for me']) {
      askedFor.length = 0;
      const r = await ask(member(1), message);
      assert.equal(r.data.isRefused, true, message);
      assert.equal(r.data.suggestedScreen, 'OPEN_BOOKINGS', message);
      assert.deepEqual(askedFor, []);
    }
    const guide = await ask(member(1), 'Đăng ký gói Yoga như thế nào?');
    assert.equal(guide.data.isRefused, false);
    assert.deepEqual(guide.data.sources, ['faq:3']);
    assert.equal((await ask(member(1), 'Tôi tên Huy, gói 3 tháng giá bao nhiêu?')).data.isRefused, false);
  });

  it('TC-AI-09 the chat limit is 10 a minute for each account: 429 RATE_LIMITED with Retry-After', async () => {
    const h = member(1, 9100);
    for (let i = 0; i < 10; i++) assert.equal((await ask(h, 'Gói giá bao nhiêu?')).status, 200, `request ${i + 1}`);
    const limited = await ask(h, 'Gói giá bao nhiêu?');
    assert.equal(limited.status, 429);
    assert.equal(limited.code, 'RATE_LIMITED');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.ok(limited.json.error.requestId);
    // The limit is per account, not per IP: another member on the same address is still answered.
    assert.equal((await ask(member(2, 9101), 'Gói giá bao nhiêu?')).status, 200);
  });

  it('TC-AI-11 the group class timetable and the exercise library are answered from the data (B010)', async () => {
    useFakes(clock, { now: () => new Date(2026, 11, 16, 9) }); // a Wednesday
    const cases = [
      ['When and where is the Yoga Basics class?', 'en', 'view:GROUP_SESSION', /^Yoga Basics: 18\/12\/2026, 19\/12\/2026 18:00–19:00, FITLife Q1 \(Coach An\)$/],
      ['Lịch lớp Yoga tuần này thế nào?', 'vi', 'view:GROUP_SESSION', /Yoga Basics/],
      ['Tuần này có lớp yoga nào không?', 'vi', 'view:GROUP_SESSION', /Yoga Basics/], // not the package prices
      ['What group classes are coming up?', 'en', 'view:GROUP_SESSION', /Yoga Basics/],
      ['Which equipment and muscle group are listed for Band Row?', 'en', 'view:EXERCISE', /Band Row: Gym, Beginner\. Resistance band; back\./],
      ['Thư viện có những bài tập nào?', 'vi', 'view:EXERCISE', /Band Row/],
      ['What time does Q1 open and what amenities does it have?', 'en', 'view:BRANCH', /FITLife Q1: 06:00–22:00; Sauna, Wifi/],
      ['When does my yoga package expire?', 'en', 'view:PURCHASED_PACKAGE', /PT 10 buổi/], // not the timetable
    ];
    for (const [message, language, source, pattern] of cases) {
      const r = await call('POST', '/ai/chat', { headers: member(1), body: { message, language } });
      assert.equal(r.data.isRefused, false, message);
      assert.ok(r.data.sources.includes(source), `${message}: ${r.data.sources}`);
      assert.match(r.data.answer, pattern, message);
    }
  });

  it('TC-AI-12 a question with several tier names gets the tier table; "do I have" gets the own packages (B012)', async () => {
    const tiers = await call('POST', '/ai/chat', { headers: member(1), body: { message: 'What points and discount apply to Silver, Gold and Platinum?', language: 'en' } });
    assert.deepEqual(tiers.data.sources, ['view:MEMBER_TIER']);
    assert.match(tiers.data.answer, /Silver: 0 points, 5%\nGold: 200 points, 10%/);
    const own = await call('POST', '/ai/chat', { headers: member(1), body: { message: 'What packages do I have and how many PT sessions remain?', language: 'en' } });
    assert.ok(own.data.sources.includes('view:PURCHASED_PACKAGE'));
    assert.match(own.data.answer, /7 PT sessions remaining/);
  });

  it('TC-AI-15 "tomorrow", "this week" and "next week" give only the classes of those days', async () => {
    useFakes(clock, { now: () => new Date(2026, 11, 16, 9) }); // a Wednesday
    useFakes(repo, { listUpcomingClasses: async () => ['16', '17', '20', '21', '27', '28'].map((d) => ({ ClassName: 'Yoga', SessionDate: `2026-12-${d}`, StartTime: '18:00', EndTime: '19:00', BranchName: 'Q1', InstructorName: 'An' })) });
    const days = async (message, language) => {
      const r = await call('POST', '/ai/chat', { headers: member(1), body: { message, language } });
      return (r.data.answer.match(/\d{2}(?=\/12\/2026)/g) || []).join(' ');
    };
    assert.equal(await days('Hôm nay có lớp yoga nào?', 'vi'), '16');
    assert.equal(await days('Có lớp yoga nào ngày mai?', 'vi'), '17');
    assert.equal(await days('Tuần này có lớp yoga nào?', 'vi'), '16 17 20');
    assert.equal(await days('Which classes are there next week?', 'en'), '21 27');
    assert.equal(await days('Lịch lớp yoga', 'vi'), '16 17 20 21 27 28');
    useFakes(clock, { now: () => new Date(2026, 11, 20, 9) }); // on a Sunday, next week starts tomorrow
    assert.equal(await days('Tuần sau có lớp yoga nào?', 'vi'), '21 27');
  });

  it('TC-AI-14 exercises are filtered by muscle group and use the words of the app; parking is a FITLife question without data', async () => {
    const answer = async (message, language) => (await call('POST', '/ai/chat', { headers: member(1), body: { message, language } })).data;
    // A back squat trains the legs: it is not an exercise for the back.
    assert.equal((await answer('Bài tập cho nhóm cơ lưng', 'vi')).answer, 'Bài tập cho lưng:\nBand Row: Gym, Cơ bản. Resistance band; back.');
    assert.equal((await answer('Có bài tập chân nào không?', 'vi')).answer, 'Bài tập cho chân:\nGiãn cơ đùi sau: Giãn cơ, Trung bình\nBarbell Back Squat: Gym, Trung bình. Bar on upper back.');
    assert.equal((await answer('Which exercises are for legs?', 'en')).answer, 'Exercises for legs:\nGiãn cơ đùi sau: Stretching, Intermediate\nBarbell Back Squat: Gym, Intermediate. Bar on upper back.');
    // No entry for the muscle group, or no muscle group ("vài" is not "vai"): the whole library.
    assert.match((await answer('Bài tập cho vai', 'vi')).answer, /^Thư viện chưa ghi bài tập nào cho vai\. Các bài tập hiện có:\nBand Row: .*\nGiãn cơ đùi sau: /);
    assert.match((await answer('Cho tôi vài bài tập', 'vi')).answer, /^Band Row: .*\nGiãn cơ đùi sau: /);
    for (const [message, language] of [['Where can I park?', 'en'], ['Where can I park at FITLife?', 'en'], ['Gửi xe ở đâu?', 'vi']]) {
      const r = await answer(message, language);
      assert.equal(r.isRefused, false, message);
      assert.deepEqual(r.sources, [], message);
      assert.match(r.answer, language === 'vi' ? /^Chưa tìm thấy thông tin phù hợp/ : /^No matching approved information/, message);
    }
  });

  it('TC-AI-13 identical own packages are one line with their number, and the sessions are added up', async () => {
    const pt = DATA[1].packages[0];
    useFakes(repo, { listPurchasedPackages: async () => [pt, { ...pt, RemainingSessions: 10 }, pt, pt, { ...pt, State: 'Expired', RemainingSessions: 5 }] });
    const lines = (await ask(member(1), 'Tôi còn bao nhiêu buổi PT?')).data.answer.split('\n').filter((l) => l.includes('buổi PT'));
    assert.deepEqual(lines, [
      '3 gói giống nhau, mỗi gói: PT 10 buổi: Hợp lệ, 30/01/2027, 7 buổi PT còn lại',
      'PT 10 buổi: Hợp lệ, 30/01/2027, 10 buổi PT còn lại',
      'PT 10 buổi: Hết hạn, 30/01/2027, 5 buổi PT còn lại',
      'Tổng cộng còn 31 buổi PT.', // valid packages only
    ]);
  });

  it('TC-AI-10 the assistant repository is read only: no write statement in its SQL', () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/modules/assistant/assistant.repository.js'), 'utf8');
    assert.doesNotMatch(source.replace(/^\s*(\/\/|\*).*$/gm, ''), /\b(INSERT|UPDATE|DELETE|MERGE|EXEC|EXECUTE|DROP|ALTER|TRUNCATE|CREATE)\b/i);
  });
});
