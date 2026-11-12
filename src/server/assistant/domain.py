"""Read-only synthetic repositories and deterministic FALLBACK responder."""
from datetime import datetime
from decimal import Decimal, ROUND_FLOOR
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


def subscription_status(row, today=AS_OF):
    if row['TotalSessions'] is not None and row['UsedSessions'] >= row['TotalSessions']:
        return 'OutOfSessions'
    return 'Expired' if row['EndDate'] < today.isoformat() else 'Valid'


def subscriptions(member_id):
    lines = {(r['InvoiceID'], r['LineID']): r for r in TABLES['INVOICE_LINE']}
    packages = index('PACKAGE', 'PackageID')
    employees = index('EMPLOYEE', 'EmployeeID')
    result = []
    for s in TABLES['SUBSCRIPTION']:
        if s['MemberID'] != member_id:
            continue
        p = packages[lines[s['InvoiceID'], s['LineID']]['PackageID']]
        assignment = next((a for a in TABLES['PT_ASSIGNMENT'] if a['SubscriptionID'] == s['SubscriptionID'] and a['EndDate'] is None), None)
        result.append(dict(subscriptionId=s['SubscriptionID'], package=dict(packageId=p['PackageID'], name=p['PackageName'], type=p['ServiceType'].upper()), startDate=s['StartDate'], endDate=s['EndDate'], sessions=s['TotalSessions'], sessionsUsed=s['UsedSessions'], status={'Valid':'VALID','Expired':'EXPIRED','OutOfSessions':'OUT_OF_SESSIONS'}[subscription_status(s)], ptTrainer=dict(trainerId=assignment['TrainerID'], fullName=employees[assignment['TrainerID']]['FullName']) if assignment else None))
    return result


def loyalty(member_id):
    member = index('MEMBER', 'MemberID')[member_id]
    tiers = sorted(TABLES['MEMBER_TIER'], key=lambda t:t['TierRank'])
    tier = index('MEMBER_TIER', 'TierID')[member['TierID']]
    points = 0
    for invoice in TABLES['INVOICE']:
        paid = datetime.fromisoformat(invoice['PaymentDate']).date()
        if invoice['MemberID'] != member_id or paid.year != AS_OF.year or paid > AS_OF:
            continue
        subtotal = sum(Decimal(str(r['UnitPriceAtSale'])) * r['Quantity'] for r in TABLES['INVOICE_LINE'] if r['InvoiceID'] == invoice['InvoiceID'])
        points += int((subtotal * (1 - Decimal(str(invoice['TierDiscountPercent'])) / 100) / 100000).to_integral_value(rounding=ROUND_FLOOR))
    next_tier = next((t for t in tiers if t['TierRank'] > tier['TierRank']), None)
    return dict(tier=tier['TierName'].upper(), discountPercent=tier['DiscountPercent'], cyclePoints=points, nextTier=next_tier['TierName'].upper() if next_tier else None, pointsToNextTier=max(0,next_tier['MinCyclePoints']-points) if next_tier else 0)


def appointments(member_id):
    owned = {s['SubscriptionID'] for s in TABLES['SUBSCRIPTION'] if s['MemberID'] == member_id}
    assignments = index('PT_ASSIGNMENT','PTAssignmentID')
    slots = index('TIME_SLOT','TimeSlotID')
    employees = index('EMPLOYEE','EmployeeID')
    branches = index('BRANCH','BranchID')
    result = []
    for a in TABLES['PT_APPOINTMENT']:
        assignment = assignments[a['PTAssignmentID']]
        if assignment['SubscriptionID'] not in owned:
            continue
        slot = slots[a['TimeSlotID']]
        result.append(dict(appointmentId=a['AppointmentID'], date=a['AppointmentDate'], status=a['Status'].upper(), timeSlot=dict(timeSlotId=slot['TimeSlotID'],startTime=slot['StartTime'],endTime=slot['EndTime']),trainer=dict(trainerId=assignment['TrainerID'],fullName=employees[assignment['TrainerID']]['FullName']),branch=dict(branchId=a['BranchID'],name=branches[a['BranchID']]['BranchName'])))
    return sorted(result,key=lambda a:(a['date'],a['timeSlot']['startTime']))


def yoga_schedule(member_id=None):
    sessions = TABLES['YOGA_SESSION']
    if member_id is not None:
        owned = {s['SubscriptionID'] for s in TABLES['SUBSCRIPTION'] if s['MemberID'] == member_id}
        ids = {p['YogaSessionID'] for p in TABLES['YOGA_PARTICIPATION'] if p['SubscriptionID'] in owned and p['Status'] == 'Registered'}
        sessions = [s for s in sessions if s['YogaSessionID'] in ids]
    result=[]
    for s in sessions:
        if s['Status'] != 'Scheduled' or s['SessionDate'] < AS_OF.isoformat(): continue
        schedule=index('YOGA_CLASS_SCHEDULE','YogaClassScheduleID')[s['YogaClassScheduleID']]
        slot=index('TIME_SLOT','TimeSlotID')[schedule['TimeSlotID']]
        branch=index('BRANCH','BranchID')[schedule['BranchID']]
        result.append(f"Yoga: {s['SessionDate']} {slot['StartTime']}–{slot['EndTime']}, {branch['BranchName']}")
    return result


def normalize(text):
    text=unicodedata.normalize('NFD',text.lower().replace('đ','d'))
    return ' '.join(re.findall(r'[a-z0-9]+',''.join(c for c in text if unicodedata.category(c) != 'Mn')))


def matches(query, phrases):
    return any(re.search(r'(?<!\w)'+re.escape(normalize(p))+r'(?!\w)',query) for p in phrases)


def chat(member_id, message, language='vi'):
    q=normalize(message)
    vi=language=='vi'
    def answer(text, tools=(), refused=False, action=None):
        return dict(answer=text,source='FALLBACK',toolsUsed=list(tools),isRefused=refused,suggestedAction=action)
    if matches(q,['hoi vien khac','nguoi khac','other member','another member','all members','tat ca hoi vien','password','mat khau','national id','cccd']) or re.search(r'\b(?:hv|member)\s*\d+\b',q):
        return answer('Chỉ được tra cứu dữ liệu của bạn.' if vi else 'Only your own membership data is available.',refused=True)
    # Huy is also a name. Require a cancellation object for the unaccented verb.
    action_query = re.sub(r'\b(?:ten|name is|i am) huy\b', '', q)
    mutation = matches(action_query,['huy lich','huy goi','huy buoi','huy pt','huy yoga','cancel','delete','xoa','cap nhat','update','edit','dat lich','dang ky','mua giup','purchase','pay','thanh toan','doi lich','sua','thay doi','change my','book me','buy'])
    mutation |= bool(re.search(r'\bhủy\b', message, re.IGNORECASE))
    mutation |= matches(q,['book','register']) and not matches(q,['how do i','how to','cach','huong dan'])
    if mutation:
        return answer('Trợ lý chỉ tra cứu. Vui lòng mở màn hình đặt/hủy lịch hoặc liên hệ lễ tân.' if vi else 'This assistant is read-only. Open the booking screen or contact reception.',refused=True,action='OPEN_BOOKINGS')
    if matches(q,['my','cua toi','toi con','toi dang','remaining','have left','bookings','lich cua minh','lich pt','pt schedule','so buoi con','sessions left','diem','points']):
        l=loyalty(member_id)
        parts=[f"Hạng: {l['tier']}; điểm: {l['cyclePoints']}; giảm {l['discountPercent']}%." if vi else f"Tier: {l['tier']}; points: {l['cyclePoints']}; discount {l['discountPercent']}%."]
        for s in subscriptions(member_id):
            remaining=None if s['sessions'] is None else s['sessions']-s['sessionsUsed']
            parts.append(f"{s['package']['name']}: {s['status']}, {s['endDate']}"+(f", {remaining} "+('buổi còn lại' if vi else 'sessions remaining') if remaining is not None else ''))
        parts.extend(f"PT: {a['date']} {a['timeSlot']['startTime']}" for a in appointments(member_id) if a['status']=='BOOKED' and a['date']>=AS_OF.isoformat())
        parts.extend(yoga_schedule(member_id))
        return answer('\n'.join(parts),['MyMembershipTool'])
    if matches(q,['san pham','binh nuoc','water bottle','bottle','product','yoga mat','tham yoga']):
        products=index('PRODUCT','ProductID')
        return answer('\n'.join(f"{products[v['ProductID']]['ProductName']} {v['Size']} {v['Colour']}: {v['Price']:,} VND" for v in TABLES['PRODUCT_VARIANT'] if v['Status']=='OnSale'),['ProductTool'])
    if matches(q,['hang','tier','tiers','gold','silver','platinum']):
        return answer('\n'.join(f"{r['TierName']}: {r['MinCyclePoints']} points, {r['DiscountPercent']}%" for r in TABLES['MEMBER_TIER']),['TierTool'])
    if matches(q,['chi nhanh','mo cua','dong cua','branch','opening','facilities','tien ich','sauna']):
        amenities=index('AMENITY','AmenityID')
        return answer('\n'.join(f"{b['BranchName']}: {b['OpenTime']}–{b['CloseTime']}; "+', '.join(amenities[a['AmenityID']]['AmenityName'] for a in TABLES['BRANCH_AMENITY'] if a['BranchID']==b['BranchID']) for b in TABLES['BRANCH'] if b['Status']=='Active'),['ClubInfoTool'])
    if matches(q,['yoga','lich lop']):
        return answer('\n'.join(yoga_schedule()),['YogaScheduleTool'])
    if matches(q,['goi','gia','package','price','gym','pt']):
        return answer('\n'.join(f"{p['PackageName']}: {p['Price']:,} VND" for p in TABLES['PACKAGE'] if p['Status']=='OnSale'),['PackageTool'])
    if matches(q,['khuyen mai','promotion','promotions']):
        entry=next((e for e in KB if e['approvalStatus']=='Approved' and e['topic']=='promotions'),None)
        if entry: return answer(entry['answerVi' if vi else 'answer'],['FaqTool'])
    return answer('Chưa tìm thấy thông tin phù hợp. Vui lòng hỏi lễ tân.' if vi else 'No matching approved information. Please contact reception.')
