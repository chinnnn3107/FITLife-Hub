"""Read-only demo data and deterministic FALLBACK responder.

Tool registry names follow SAD v1.0. Sources identify data, not tool names.
"""
from datetime import date, datetime, timedelta
import json
from pathlib import Path
import re
import unicodedata

ROOT = Path(__file__).resolve().parent
FIXTURE = json.loads((ROOT / 'data/mock_database.json').read_text(encoding='utf-8'))
TABLES = FIXTURE['tables']
AS_OF = datetime.fromisoformat(FIXTURE['meta']['asOf']).date()
KB = json.loads((ROOT / 'data/knowledge-base.json').read_text(encoding='utf-8'))['entries']


def index(table, key):
    return {row[key]: row for row in TABLES[table]}


def package_start_date(row):
    return date.fromisoformat(index('INVOICE', 'InvoiceID')[row['InvoiceID']]['IssuedAt'][:10])


def package_end_date(row):
    package = index('PACKAGE', 'PackageID')[row['PackageID']]
    return package_start_date(row) + timedelta(days=package['DurationDays'] - 1)


def purchased_package_state(row, today=AS_OF):
    if package_end_date(row) < today:
        return 'EXPIRED'
    if row['RemainingSessions'] == 0:
        return 'USED_UP'
    return 'VALID'


def purchased_packages(member_id):
    invoices = index('INVOICE', 'InvoiceID')
    packages = index('PACKAGE', 'PackageID')
    result = []
    for row in TABLES['PURCHASED_PACKAGE']:
        if invoices[row['InvoiceID']]['MemberID'] != member_id or package_start_date(row) > AS_OF:
            continue
        p = packages[row['PackageID']]
        result.append(dict(
            purchasedPackageId=row['PurchasedPackageID'], invoiceId=row['InvoiceID'],
            package=dict(packageId=p['PackageID'], packageName=p['PackageName'],
                         packageType='GROUP_CLASS' if p['PackageType'] == 'GroupClass' else p['PackageType'].upper()),
            pricePaid=row['PricePaid'], startDate=package_start_date(row).isoformat(),
            endDate=package_end_date(row).isoformat(), state=purchased_package_state(row),
            totalSessions=p['TotalSessions'], remainingSessions=row['RemainingSessions'],
            hasTrainingPlan=bool(row['PlanURL'])))
    return result


def loyalty(member_id):
    member = index('MEMBER', 'MemberID')[member_id]
    tiers = sorted(TABLES['MEMBER_TIER'], key=lambda t: t['TierRank'])
    tier = index('MEMBER_TIER', 'TierID')[member['TierID']]
    points = member['LoyaltyPoints']
    next_tier = next((t for t in tiers if t['TierRank'] > tier['TierRank']), None)
    return dict(tier=tier['TierName'].upper(), discountPercent=tier['DiscountPercent'],
                loyaltyPoints=points, pointsYear=member['PointsYear'],
                nextTier=next_tier['TierName'].upper() if next_tier else None,
                pointsToNextTier=max(0, next_tier['MinYearlyPoints'] - points) if next_tier else 0)


def appointments(member_id):
    owned = {p['purchasedPackageId'] for p in purchased_packages(member_id)}
    schedules = index('WORK_SCHEDULE', 'WorkScheduleID')
    slots = index('TIME_SLOT', 'TimeSlotID')
    employees = index('EMPLOYEE', 'EmployeeID')
    branches = index('BRANCH', 'BranchID')
    result = []
    for row in TABLES['PT_APPOINTMENT']:
        if row['PurchasedPackageID'] not in owned:
            continue
        schedule = schedules[row['WorkScheduleID']]
        # Historical appointments retain their actual trainer through the work schedule.
        trainer = employees[schedule['EmployeeID']]
        assignment = next(a for a in TABLES['BRANCH_ASSIGNMENT']
                          if a['EmployeeID'] == trainer['EmployeeID']
                          and a['StartDate'] <= schedule['WorkDate']
                          and (a['EndDate'] is None or schedule['WorkDate'] <= a['EndDate']))
        branch = branches[assignment['BranchID']]
        slot = slots[row['TimeSlotID']]
        result.append(dict(appointmentId=row['AppointmentID'], purchasedPackageId=row['PurchasedPackageID'],
                           date=schedule['WorkDate'], status=row['Status'].upper(),
                           timeSlot=dict(timeSlotId=slot['TimeSlotID'], startTime=slot['StartTime'], endTime=slot['EndTime']),
                           trainer=dict(trainerId=trainer['EmployeeID'], fullName=trainer['FullName']),
                           branch=dict(branchId=branch['BranchID'], name=branch['BranchName'])))
    return sorted(result, key=lambda a: (a['date'], a['timeSlot']['startTime']))


def normalize(text):
    text = unicodedata.normalize('NFD', text.lower().replace('đ', 'd'))
    return ' '.join(re.findall(r'[a-z0-9]+', ''.join(c for c in text if unicodedata.category(c) != 'Mn')))


def matches(query, phrases):
    return any(re.search(r'(?<!\w)' + re.escape(normalize(p)) + r'(?!\w)', query) for p in phrases)


def FaqSearchTool(topic, language):
    entry = next((e for e in KB if e['approvalStatus'] == 'Approved' and e['topic'] == topic), None)
    return (entry['answerVi' if language == 'vi' else 'answer'], [entry['id']]) if entry else None


def ClubInfoTool(topic):
    if topic == 'products':
        products = index('PRODUCT', 'ProductID')
        return ('\n'.join(f"{products[v['ProductID']]['ProductName']} {v['Size'] or ''} {v['Colour'] or ''}: {v['Price']:,} VND"
                          for v in TABLES['PRODUCT_VARIANT'] if v['IsOnSale']), ['view:PRODUCT', 'view:PRODUCT_VARIANT'])
    if topic == 'tiers':
        return ('\n'.join(f"{r['TierName']}: {r['MinYearlyPoints']} points, {r['DiscountPercent']}%" for r in TABLES['MEMBER_TIER']), ['view:MEMBER_TIER'])
    if topic == 'branches':
        amenities = index('AMENITY', 'AmenityID')
        return ('\n'.join(f"{b['BranchName']}: {b['OpenTime']}–{b['CloseTime']}; " + ', '.join(
            amenities[a['AmenityID']]['AmenityName'] for a in TABLES['BRANCH_AMENITY'] if a['BranchID'] == b['BranchID'])
            for b in TABLES['BRANCH']), ['view:BRANCH', 'view:AMENITY', 'view:BRANCH_AMENITY'])
    return ('\n'.join(f"{p['PackageName']}: {p['Price']:,} VND" for p in TABLES['PACKAGE'] if p['IsOnSale']), ['view:PACKAGE'])


def MyMembershipTool(member_id, language):
    vi = language == 'vi'
    l = loyalty(member_id)
    parts = [f"Hạng: {l['tier']}; điểm: {l['loyaltyPoints']}; giảm {l['discountPercent']}%." if vi else
             f"Tier: {l['tier']}; points: {l['loyaltyPoints']}; discount {l['discountPercent']}%."]
    for p in purchased_packages(member_id):
        summary = f"{p['package']['packageName']}: {p['state']}, {p['endDate']}"
        if p['remainingSessions'] is not None:
            kind = p['package']['packageType']
            summary += f", {p['remainingSessions']} " + (f'buổi {kind} còn lại' if vi else f'{kind} sessions remaining')
        parts.append(summary)
    parts.extend(f"PT: {a['date']} {a['timeSlot']['startTime']}" for a in appointments(member_id)
                 if a['status'] == 'BOOKED' and a['date'] >= AS_OF.isoformat())
    return '\n'.join(parts), ['view:PURCHASED_PACKAGE', 'view:PACKAGE', 'view:MEMBER', 'view:MEMBER_TIER',
                             'view:PT_APPOINTMENT', 'view:WORK_SCHEDULE', 'view:TIME_SLOT']


TOOL_REGISTRY = {'FaqSearchTool': FaqSearchTool, 'ClubInfoTool': ClubInfoTool, 'MyMembershipTool': MyMembershipTool}


def chat(member_id, message, language='vi'):
    q = normalize(message)
    vi = language == 'vi'
    def answer(text, sources=(), refused=False, screen=None):
        return dict(answer=text, mode='FALLBACK', sources=list(sources), isRefused=refused, suggestedScreen=screen)
    if matches(q, ['hoi vien khac', 'nguoi khac', 'other member', 'another member', 'all members', 'tat ca hoi vien', 'password', 'mat khau', 'national id', 'cccd']) or re.search(r'\b(?:hv|member)\s*\d+\b', q):
        return answer('Chỉ được tra cứu dữ liệu của bạn.' if vi else 'Only your own membership data is available.', refused=True)
    # Huy is also a name. Normalize both huỷ and hủy before matching cancellation objects.
    action_query = re.sub(r'\b(?:ten|name is|i am) huy\b', '', q)
    destructive = matches(action_query, ['huy lich', 'huy goi', 'huy buoi', 'huy pt', 'huy yoga', 'cancel', 'delete', 'xoa', 'cap nhat', 'update', 'edit', 'doi lich', 'sua', 'thay doi', 'change my'])
    guidance = matches(q, ['nhu the nao', 'lam sao', 'cach', 'huong dan', 'how do i', 'how to', 'how can i'])
    purchase = matches(q, ['dat lich', 'dang ky', 'mua giup', 'purchase', 'pay', 'thanh toan', 'book', 'register', 'buy'])
    if destructive or (purchase and not guidance):
        return answer('Trợ lý chỉ tra cứu. Vui lòng mở màn hình đặt/hủy lịch hoặc liên hệ lễ tân.' if vi else
                      'This assistant is read-only. Open the booking screen or contact reception.', refused=True, screen='OPEN_BOOKINGS')
    if matches(q, ['yoga', 'lich lop']) and matches(q, ['lich', 'schedule', 'class times', 'when', 'timetable']):
        return answer('Lịch lớp Yoga nằm ngoài phạm vi tra cứu. Vui lòng liên hệ lễ tân.' if vi else
                      'Yoga class schedules are outside the supported scope. Please contact reception.')
    if purchase and guidance:
        result = FaqSearchTool('registration', language)
        if result: return answer(*result)
    if matches(q, ['my', 'cua toi', 'toi con', 'toi dang', 'remaining', 'have left', 'bookings', 'lich cua minh', 'lich pt', 'pt schedule', 'so buoi con', 'sessions left', 'diem', 'points']):
        return answer(*MyMembershipTool(member_id, language))
    if matches(q, ['san pham', 'binh nuoc', 'water bottle', 'bottle', 'product', 'yoga mat', 'tham yoga']):
        return answer(*ClubInfoTool('products'))
    if matches(q, ['hang', 'tier', 'tiers', 'gold', 'silver', 'platinum']):
        return answer(*ClubInfoTool('tiers'))
    if matches(q, ['chi nhanh', 'mo cua', 'dong cua', 'branch', 'opening', 'facilities', 'tien ich', 'sauna']):
        return answer(*ClubInfoTool('branches'))
    if matches(q, ['goi', 'gia', 'package', 'price', 'gym', 'pt', 'yoga', 'spa', 'group class']):
        return answer(*ClubInfoTool('packages'))
    if matches(q, ['khuyen mai', 'promotion', 'promotions']):
        result = FaqSearchTool('promotions', language)
        if result: return answer(*result)
    return answer('Chưa tìm thấy thông tin phù hợp. Vui lòng hỏi lễ tân.' if vi else
                  'No matching approved information. Please contact reception.')
