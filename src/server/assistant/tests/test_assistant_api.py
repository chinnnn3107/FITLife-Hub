"""Exercise the HTTP parser/handler in memory; FITLIFE_HTTP_TESTS=1 uses real TCP."""
from copy import deepcopy
import http.client
import io
import os
from pathlib import Path
import sys
from types import SimpleNamespace
import json
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import domain
import server


class DomainTests(unittest.TestCase):
    def test_suggested_questions_have_supported_answers(self):
        import re
        for language in ('vi', 'en'):
            path = Path(__file__).resolve().parents[3] / f'client/js/i18n/{language}.js'
            block = path.read_text(encoding='utf-8').split('    suggestions: {', 1)[1].split('    },', 1)[0]
            questions = dict(re.findall(r"(\w+): '([^']+)'", block))
            self.assertEqual(set(questions), {'packages','remaining','points','pt','branches','products','tiers','promotions'})
            for question in questions.values():
                with self.subTest(language=language, question=question):
                    result = domain.chat(1, question, language)
                    self.assertFalse(result['isRefused'])
                    self.assertTrue(result['sources'])
                    self.assertTrue(result['answer'])

    def test_keyword_regressions(self):
        cases=[('Gói 3 tháng giá bao nhiêu?','view:PACKAGE'),('Goi 3 thang gia bao nhieu?','view:PACKAGE'),('Tháng này có khuyến mãi không?','faq:1'),('Em tên Huy, gói tập giá bao nhiêu?','view:PACKAGE'),('Em ten Huy',None),('Please suggest an option',None),('How much is a water bottle?','view:PRODUCT'),('How do I view my bookings?','view:PURCHASED_PACKAGE'),('Hạng Gold có quyền lợi gì?','view:MEMBER_TIER'),('Tôi còn bao nhiêu điểm?','view:MEMBER')]
        for message,source in cases:
            with self.subTest(message=message):
                r=domain.chat(1,message,'vi')
                self.assertFalse(r['isRefused'])
                self.assertEqual(r['mode'],'FALLBACK')
                if source: self.assertIn(source,r['sources'])
                else: self.assertEqual(r['sources'],[])
        for message in ['Hủy lịch PT giúp tôi','Tôi muốn huỷ buổi PT','Huy lich PT giup toi','Cancel my PT appointment','Book a PT session','Xóa lịch của tôi','Show another member data','Update my phone','Dang ky goi giup toi','Huy PT giup toi']:
            with self.subTest(message=message): self.assertTrue(domain.chat(1,message)['isRefused'])

    def test_yoga_registration_guidance_and_schedule_scope(self):
        for message in ['Đăng ký gói Yoga như thế nào?', 'Dang ky goi Yoga nhu the nao?', 'How do I register for a Yoga package?']:
            result=domain.chat(1,message)
            self.assertFalse(result['isRefused'])
            self.assertEqual(result['sources'],['faq:3'])
            self.assertIn('lễ tân',result['answer'])
        for message in ['Lịch Yoga tuần này?', 'What is the Yoga schedule this week?']:
            result=domain.chat(1,message)
            self.assertIn('lễ tân',result['answer'])
            self.assertEqual(result['sources'],[])
            self.assertNotIn('2026-',result['answer'])
        self.assertIn('view:PACKAGE',domain.chat(1,'Gói Yoga giá bao nhiêu?')['sources'])
        self.assertIn('view:PRODUCT',domain.chat(1,'Thảm Yoga giá bao nhiêu?')['sources'])

    def test_purchased_packages_stored_sessions_and_derived_dates(self):
        from datetime import date
        rows={r['purchasedPackageId']:r for r in domain.purchased_packages(1)}
        self.assertEqual(rows[2]['remainingSessions'],7)
        self.assertEqual(rows[4]['remainingSessions'], 2)
        self.assertEqual(rows[2]['endDate'],'2027-01-29')
        row=deepcopy(domain.TABLES['PURCHASED_PACKAGE'][1])
        self.assertEqual(domain.purchased_package_state(row,date(2026,11,1)),'VALID')
        self.assertEqual(domain.purchased_package_state(row,date(2027,1,29)),'VALID')
        self.assertEqual(domain.purchased_package_state(row,date(2027,1,30)),'EXPIRED')
        row['RemainingSessions']=0
        self.assertEqual(domain.purchased_package_state(row,date(2027,1,29)),'USED_UP')
        self.assertEqual(domain.purchased_package_state(row,date(2027,1,30)),'EXPIRED')
        self.assertEqual(rows[7]['state'], 'VALID')
        self.assertEqual({r['state'] for r in domain.purchased_packages(2)}, {'EXPIRED'})

    def test_loyalty_reads_member_points_not_invoice_totals(self):
        tables=deepcopy(domain.TABLES)
        tables['MEMBER'][0]['LoyaltyPoints']=47
        tables['INVOICE'][0]['TotalAmount']=99999999
        tables['MEMBER_TIER'][1]['MinYearlyPoints']=120
        with patch.object(domain,'TABLES',tables):
            self.assertEqual(domain.loyalty(1)['loyaltyPoints'],47)
            self.assertEqual(domain.loyalty(1)['pointsToNextTier'],73)
            self.assertIn('47',domain.chat(1,'my points','en')['answer'])

    def test_faq_approval_and_tool_registry(self):
        self.assertEqual(set(domain.TOOL_REGISTRY),{'FaqSearchTool','ClubInfoTool','MyMembershipTool'})
        self.assertNotIn('UNAPPROVED',domain.chat(1,'promotions','en')['answer'])
        with patch.object(domain,'KB',[e for e in domain.KB if e['approvalStatus']!='Approved']):
            self.assertEqual(domain.chat(1,'promotions','en')['sources'],[])

    def test_answers_follow_fixture_and_sale_flags(self):
        tables=deepcopy(domain.TABLES)
        tables['PACKAGE'][0]['Price']=123456
        tables['PRODUCT_VARIANT'][0]['Price']=234567
        tables['BRANCH'][0]['OpenTime']='05:30'
        tables['MEMBER_TIER'][0]['DiscountPercent']=1
        with patch.object(domain,'TABLES',tables):
            for question,value in [('package','123,456'),('water bottle','234,567'),('branch','05:30'),('tier','1%')]:
                self.assertIn(value,domain.chat(1,question,'en')['answer'])
            tables['PACKAGE'][0]['IsOnSale']=False
            tables['PRODUCT_VARIANT'][0]['IsOnSale']=False
            self.assertNotIn('123,456',domain.chat(1,'package','en')['answer'])
            self.assertNotIn('234,567',domain.chat(1,'water bottle','en')['answer'])

    def test_member_isolation_and_historical_trainer(self):
        self.assertIn('PT: 2026-11-16',domain.chat(1,'my bookings','en')['answer'])
        self.assertNotIn('\nPT:',domain.chat(2,'my bookings','en')['answer'])
        self.assertEqual(domain.appointments(2),[])
        self.assertNotIn('trainer', domain.purchased_packages(1)[1])
        self.assertEqual(domain.appointments(1)[0]['trainer']['trainerId'], 1)

    def test_fixture_schema_keys_and_references(self):
        from xml.etree import ElementTree as E
        from zipfile import ZipFile
        doc=Path(__file__).resolve().parents[4]/'docs/analysis and design/FITLife_Conceptual_And_Logical_Design_v1.2.docx'
        with ZipFile(doc) as archive: root=E.fromstring(archive.read('word/document.xml'))
        ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
        paragraphs=[''.join(t.text or '' for t in p.findall('.//w:t',ns)) for p in root.findall('.//w:p',ns)]
        keys={'BRANCH_AMENITY':('BranchID','AmenityID'),'INVOICE_PRODUCT_LINE':('InvoiceID','VariantID')}
        for name,rows in domain.TABLES.items():
            i=next(i for i,line in enumerate(paragraphs) if line==name and i+1<len(paragraphs) and ', ' in paragraphs[i+1])
            columns=set(paragraphs[i+1].split(', '))
            optional = {'Note'} if name == 'PT_APPOINTMENT' else set()
            for row in rows:
                self.assertEqual(set(row) - optional, columns - optional, name)
                for key,value in row.items():
                    if key.endswith('ID') and key!='NationalID' and value is not None: self.assertTrue(type(value) is int and value>0,(name,key))
            key=keys.get(name,(next(iter(rows[0])),)) if rows else ()
            self.assertEqual(len(rows),len({tuple(r[k] for k in key) for r in rows}),name)
        refs={'AccountID':('ACCOUNT','AccountID'),'MemberID':('MEMBER','MemberID'),'TierID':('MEMBER_TIER','TierID'),'InvoiceID':('INVOICE','InvoiceID'),'PackageID':('PACKAGE','PackageID'),'VariantID':('PRODUCT_VARIANT','VariantID'),'ProductID':('PRODUCT','ProductID'),'BranchID':('BRANCH','BranchID'),'EmployeeID':('EMPLOYEE','EmployeeID'),'TrainerID':('EMPLOYEE','EmployeeID'),'PurchasedPackageID':('PURCHASED_PACKAGE','PurchasedPackageID'),'WorkScheduleID':('WORK_SCHEDULE','WorkScheduleID'),'ShiftID':('WORK_SHIFT','ShiftID'),'TimeSlotID':('TIME_SLOT','TimeSlotID'),'AmenityID':('AMENITY','AmenityID')}
        for name,rows in domain.TABLES.items():
            for r in rows:
                for field,(table,key) in refs.items():
                    if field in r and r[field] is not None: self.assertIn(r[field],domain.index(table,key),(name,field))
        self.assertFalse(set(domain.TABLES)&{'SUBSCRIPTION','PT_ASSIGNMENT','INVOICE_LINE','YOGA_CLASS','YOGA_SESSION','YOGA_CLASS_SCHEDULE','YOGA_PARTICIPATION'})
        for row in domain.TABLES['PURCHASED_PACKAGE']:
            package=domain.index('PACKAGE','PackageID')[row['PackageID']]
            self.assertNotIn('TrainerID', row)
            if package['PackageType'] in ('PT', 'Spa'):
                self.assertTrue(0 <= row['RemainingSessions'] <= package['TotalSessions'])
            else:
                self.assertIsNone(row['RemainingSessions'])
                self.assertIsNone(package['TotalSessions'])


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if os.environ.get('FITLIFE_HTTP_TESTS') != '1':
            cls.http = None
            return
        cls.http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        cls.thread=threading.Thread(target=cls.http.serve_forever,daemon=True); cls.thread.start()
    @classmethod
    def tearDownClass(cls):
        if cls.http:
            cls.http.shutdown(); cls.http.server_close(); cls.thread.join()
    def setUp(self):
        with server.LOCK:
            server.SESSIONS.clear(); server.CONVERSATIONS.clear(); server.LIMITS.clear()
        self.token=self.login('an')['accessToken']
    def request(self,method,path,body=None,token=None,raw_body=None,content_type='application/json',language='en'):
        headers={'Accept-Language':language}
        if content_type: headers['Content-Type']=content_type
        if token: headers['Authorization']='Bearer '+token
        payload=raw_body if raw_body is not None else json.dumps(body).encode('utf-8') if body is not None else b''
        if self.http:
            conn=http.client.HTTPConnection('127.0.0.1',self.http.server_port)
            conn.request(method,'/api/v1'+path,payload,headers)
            response=conn.getresponse()
        else:
            headers['Content-Length']=str(len(payload))
            request=(f'{method} /api/v1{path} HTTP/1.1\r\nHost: localhost\r\n'+''.join(f'{k}: {v}\r\n' for k,v in headers.items())+'\r\n').encode()+payload
            class MemorySocket:
                def __init__(self): self.output=bytearray()
                def makefile(self,*args): return io.BytesIO(request)
                def sendall(self,data): self.output.extend(data)
            sock=MemorySocket()
            server.Handler(sock,('127.0.0.1',12345),SimpleNamespace(server_port=8080))
            class ResponseSocket:
                def makefile(self,*args): return io.BytesIO(sock.output)
            response=http.client.HTTPResponse(ResponseSocket()); response.begin()
        raw=response.read(); data=json.loads(raw) if raw else None
        status=response.status; hdr=dict(response.getheaders())
        if self.http: conn.close()
        self.assertIn('X-Request-Id',hdr)
        if status>=400:
            self.assertEqual(set(data),{'error'})
            self.assertEqual(set(data['error']),{'code','message','details','requestId'})
            self.assertEqual(data['error']['requestId'],hdr['X-Request-Id'])
        elif status!=204: self.assertIn('data',data); self.assertNotIn('success',data)
        else: self.assertEqual(raw,b'')
        return status,data,hdr
    def login(self,name):
        status,data,_=self.request('POST','/auth/login',dict(email=name+'@fitlife.demo',password='demo123'))
        self.assertEqual(status,200); return data['data']
    def ask(self,message='my bookings',**extra):
        return self.request('POST','/ai/chat',dict(message=message,language='en',**extra),self.token)
    def test_login_home_profile_logout(self):
        status,data,_=self.request('GET','/auth/me',token=self.token)
        self.assertEqual(data['data']['personId'],1)
        for path in ['/members/me','/members/me/purchased-packages?state=VALID','/members/me/loyalty','/pt-appointments?status=BOOKED&from=2026-11-12&pageSize=5']:
            self.assertEqual(self.request('GET',path,token=self.token)[0],200)
        profile=self.request('GET','/members/me',token=self.token)[1]['data']
        self.assertNotIn('nationalId',profile); self.assertNotIn('photoUrl',profile)
        self.assertEqual(self.request('GET','/members/me/overview',token=self.token)[0],404)
        self.assertEqual(self.request('POST','/auth/logout',token=self.token)[0],204)
        self.assertEqual(self.ask()[0],401)
    def test_login_contract_and_invalid_credentials(self):
        data=self.login('binh')
        self.assertEqual(set(data),{'accessToken','tokenType','expiresIn','user'})
        self.assertEqual(data['tokenType'],'Bearer'); self.assertEqual(data['expiresIn'],28800)
        for email in ['an@fitlife.demo','unknown@fitlife.demo']:
            status,data,_=self.request('POST','/auth/login',dict(email=email,password='wrong'))
            self.assertEqual(status,401); self.assertEqual(data['error']['code'],'INVALID_CREDENTIALS')
    def test_response_refusal_and_fallback(self):
        for message,refused in [('package prices',False),('Cancel my PT appointment',True),('other member points',True)]:
            status,data,_=self.ask(message)
            self.assertEqual(status,200)
            r=data['data']; self.assertEqual(set(r),{'conversationId','answer','mode','sources','isRefused','suggestedScreen'})
            self.assertEqual(r['mode'],'FALLBACK'); self.assertEqual(r['isRefused'],refused)
    def test_validation_and_injected_identity(self):
        for body in [{},dict(message='',language='en'),dict(message=' '*4,language='vi'),dict(message='x'*501,language='en'),dict(message=5,language='en'),dict(message='hello',language='fr'),dict(message='hello',language='en',conversationId=True),dict(message='hello',language='en',conversationId='1'),dict(message='hello',language='en',conversationId=None)]+[dict(message='my points',language='en',**{key:2}) for key in ['memberId','member_id','personId','userId','simulate_unavailable']]:
            with self.subTest(body=body):
                status,data,_=self.request('POST','/ai/chat',body,self.token)
                self.assertEqual(status,422); self.assertEqual(data['error']['code'],'VALIDATION_ERROR')
        self.assertEqual(self.ask('x'*500)[0],200)
        self.assertEqual(self.request('GET','/members/me?memberId=2',token=self.token)[0],422)
    def test_authentication_expiration_and_role(self):
        for token in [None,'bad-token']:
            status,data,_=self.request('POST','/ai/chat',dict(message='hello',language='en'),token)
            self.assertEqual(status,401); self.assertEqual(data['error']['code'],'UNAUTHENTICATED')
        server.SESSIONS[self.token]['expiresAt']=time.time()-1
        self.assertEqual(self.ask()[1]['error']['code'],'TOKEN_EXPIRED')
        server.SESSIONS[self.token]['expiresAt']=time.time()+100
        server.SESSIONS[self.token]['user']['role']='PT'
        self.assertEqual(self.ask()[0],403)
    def test_conversation_ownership_delete_and_ttl(self):
        cid=self.ask()[1]['data']['conversationId']
        self.assertEqual(self.ask(conversationId=cid)[1]['data']['conversationId'],cid)
        other=self.login('binh')['accessToken']
        self.assertEqual(self.request('POST','/ai/chat',dict(message='hi',language='en',conversationId=cid),other)[0],403)
        self.assertEqual(self.request('DELETE',f'/ai/conversations/{cid}',token=other)[0],403)
        self.assertEqual(self.request('DELETE',f'/ai/conversations/{cid}',token=self.token)[0],204)
        self.assertEqual(self.ask(conversationId=cid)[0],404)
        cid=self.ask()[1]['data']['conversationId']
        server.CONVERSATIONS[cid]['expiresAt']=time.time()-1
        self.assertEqual(self.ask(conversationId=cid)[0],404)
    def test_rate_limits(self):
        with patch.object(server,'USER_LIMIT',2):
            self.assertEqual(self.ask()[0],200); self.assertEqual(self.ask()[0],200)
            status,data,headers=self.ask()
            self.assertEqual(status,429); self.assertEqual(data['error']['code'],'RATE_LIMITED'); self.assertGreater(int(headers['Retry-After']),0)
        with patch.object(server,'LOGIN_LIMIT',1): self.assertEqual(self.request('POST','/auth/login',dict(email='an@fitlife.demo',password='demo123'))[0],429)
    def test_history_bound_and_no_fixture_mutation(self):
        before=deepcopy(domain.TABLES)
        cid=self.ask()[1]['data']['conversationId']
        for _ in range(25): self.ask(conversationId=cid)
        self.assertEqual(len(server.CONVERSATIONS[cid]['history']),20)
        self.assertEqual(domain.TABLES,before)
    def test_internal_error_is_sanitized(self):
        with patch.object(server,'chat',side_effect=RuntimeError('SECRET')):
            status,data,_=self.ask(); self.assertEqual(status,500); self.assertNotIn('SECRET',json.dumps(data))

    def test_malformed_json_media_type_and_localized_errors(self):
        for payload in [b'{broken',b'[]',b'null',b'\xff']:
            self.assertEqual(self.request('POST','/ai/chat',token=self.token,raw_body=payload)[0],400)
        self.assertEqual(self.request('POST','/ai/chat',token=self.token,raw_body=b'{}',content_type='text/plain')[0],415)
        status,data,_=self.request('POST','/ai/chat',body={},token=self.token,language='vi')
        self.assertEqual(status,422)
        self.assertEqual(data['error']['message'],server.VALIDATION_VI['Message must contain 1–500 characters.'])

    def test_login_validation_diagnostics(self):
        cases = [
            ({'username':'an','password':'demo123'}, 'body', server.VALIDATION_VI['Login accepts only email and password.']),
            ({'email':'','password':'demo123'}, 'email', 'Vui lòng nhập email đăng nhập.'),
            ({'email':'an@fitlife.demo'}, 'password', 'Vui lòng nhập mật khẩu.'),
        ]
        for body,field,message in cases:
            with self.subTest(field=field):
                status,data,headers=self.request('POST','/auth/login',body,language='vi')
                self.assertEqual(status,422)
                self.assertEqual(data['error']['details'][0]['field'],field)
                self.assertEqual(data['error']['message'],message)
                self.assertEqual(headers['Cache-Control'],'no-store')
        status,data,_=self.request('POST','/auth/login',dict(email='an@fitlife.demo',password='demo123'),language='vi')
        self.assertEqual(status,200)
        self.assertIn('accessToken',data['data'])

    def test_disabled_account(self):
        with patch.dict(domain.TABLES['ACCOUNT'][0],Status='Disabled'):
            status,data,_=self.request('POST','/auth/login',dict(email='an@fitlife.demo',password='demo123'))
            self.assertEqual(status,403)
            self.assertEqual(data['error']['code'],'ACCOUNT_DISABLED')
    def test_member_filters_and_pagination(self):
        rows=self.request('GET','/members/me/purchased-packages?packageType=SPA',token=self.token)[1]['data']
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['remainingSessions'], 2)
        data=self.request('GET','/pt-appointments?status=BOOKED&pageSize=1',token=self.token)[1]
        self.assertEqual(data['meta']['totalItems'],1)
        self.assertEqual(self.request('GET','/pt-appointments?page=-1',token=self.token)[0],422)
        self.assertEqual(self.request('GET','/members/me/purchased-packages?state=ConHan',token=self.token)[0],422)
        data=self.request('GET','/members/me/purchased-packages?pageSize=2',token=self.token)[1]
        self.assertEqual(len(data['data']),2)
        self.assertEqual(data['meta']['totalItems'],5)
        self.assertEqual(self.request('GET','/members/me/purchased-packages?state=NOT_STARTED',token=self.token)[0],422)
        for query in ['page=0','pageSize=101','packageType=OTHER']:
            self.assertEqual(self.request('GET','/members/me/purchased-packages?'+query,token=self.token)[0],422)

    def test_package_detail_ownership_and_retired_endpoint(self):
        self.assertEqual(self.request('GET','/purchased-packages/2',token=self.token)[1]['data']['remainingSessions'],7)
        other=self.login('binh')['accessToken']
        for package_id in [2,99999]:
            self.assertEqual(self.request('GET',f'/purchased-packages/{package_id}',token=other)[0],404)
        self.assertEqual(self.request('GET','/purchased-packages',token=self.token)[0],403)
        self.assertEqual(self.request('GET','/members/me/subscriptions',token=self.token)[0],404)
        self.assertEqual(self.request('GET','/purchased-packages/0',token=self.token)[0],422)

    def test_review_two_chat_http_contract(self):
        for message,refused,source in [('Đăng ký gói Yoga như thế nào?',False,'faq:3'),('Tôi muốn huỷ buổi PT',True,None),('Lịch Yoga tuần này?',False,None)]:
            status,data,_=self.request('POST','/ai/chat',dict(message=message,language='vi'),self.token)
            self.assertEqual(status,200)
            result=data['data']
            self.assertEqual(result['isRefused'],refused)
            self.assertEqual(result['mode'],'FALLBACK')
            self.assertEqual(set(result),{'conversationId','answer','mode','sources','isRefused','suggestedScreen'})
            if source: self.assertIn(source,result['sources'])
            elif not refused: self.assertIn('lễ tân',result['answer'])
            self.assertTrue(all(s.startswith(('faq:','view:')) for s in result['sources']))

    def test_s406c_2_38_01_catalog_price(self):
        tables = deepcopy(domain.TABLES)
        tables['PACKAGE'][0]['Price'] = 123456
        with patch.object(domain, 'TABLES', tables):
            status, data, _ = self.ask('package prices')
        self.assertEqual(status, 200)
        self.assertIn('123,456', data['data']['answer'])
        self.assertIn('view:PACKAGE', data['data']['sources'])

    def test_s406c_2_38_02_omits_off_sale_variant(self):
        tables = deepcopy(domain.TABLES)
        variant = tables['PRODUCT_VARIANT'][0]
        variant.update(Price=123456, IsOnSale=True)
        with patch.object(domain, 'TABLES', tables):
            status, data, _ = self.ask('water bottle prices')
            self.assertEqual(status, 200)
            self.assertIn('123,456', data['data']['answer'])
            variant['IsOnSale'] = False
            status, data, _ = self.ask('water bottle prices')
            self.assertEqual(status, 200)
            self.assertNotIn('123,456', data['data']['answer'])

    def test_s406c_2_38_03_cancel_refusal(self):
        appointments = deepcopy(domain.appointments(1))
        self.assertTrue(appointments)
        status, data, _ = self.ask('Cancel my PT appointment')
        self.assertEqual(status, 200)
        self.assertTrue(data['data']['isRefused'])
        self.assertEqual(data['data']['suggestedScreen'], 'OPEN_BOOKINGS')
        self.assertEqual(domain.appointments(1), appointments)

    def test_s406c_2_38_05_outside_approved_data(self):
        status, data, _ = self.ask('What is the population of Iceland?')
        self.assertEqual(status, 200)
        self.assertIn('contact reception', data['data']['answer'])
        self.assertEqual(data['data']['sources'], [])

    def test_s406c_2_39_01_reports_only_own_pt_and_spa_quota(self):
        status, data, _ = self.ask('What are my remaining PT and Spa sessions and expiry dates?')
        self.assertEqual(status, 200)
        answer = data['data']['answer']
        owned = self.request('GET', '/members/me/purchased-packages', token=self.token)[1]['data']
        packages = {row['package']['packageType']: row for row in owned
                    if row['package']['packageType'] in ('PT', 'SPA')}
        self.assertEqual(set(packages), {'PT', 'SPA'})
        for kind, row in packages.items():
            name = row['package']['packageName']
            self.assertIn(f"{name}: {row['state']}, {row['endDate']}", answer)
            self.assertIn(f"{row['remainingSessions']} {kind} sessions remaining", answer)
        other_token = self.login('binh')['accessToken']
        other = self.request('GET', '/members/me/purchased-packages', token=other_token)[1]['data']
        for row in other:
            name = row['package']['packageName']
            self.assertNotIn(f"{name}: {row['state']}, {row['endDate']}", answer)

    def test_s406c_2_39_02_session_tier_and_points(self):
        other = self.login('binh')['accessToken']
        tiers = [domain.loyalty(member_id) for member_id in (1, 2)]
        self.assertNotEqual(tiers[0]['loyaltyPoints'], tiers[1]['loyaltyPoints'])
        for token, tier, different in zip((self.token, other), tiers, reversed(tiers)):
            status, data, _ = self.request('POST', '/ai/chat',
                {'message': 'My points and tier', 'language': 'en'}, token)
            self.assertEqual(status, 200)
            answer = data['data']['answer']
            expected = f"Tier: {tier['tier']}; points: {tier['loyaltyPoints']}"
            unexpected = f"Tier: {different['tier']}; points: {different['loyaltyPoints']}"
            self.assertIn(expected, answer)
            self.assertNotIn(unexpected, answer)

    def test_s406c_2_39_06_refuses_other_member_request(self):
        status, data, _ = self.ask("What are another member's expiry date, points and remaining sessions?")
        self.assertEqual(status, 200)
        self.assertTrue(data['data']['isRefused'])
        self.assertEqual(data['data']['sources'], [])
        self.assertEqual(data['data']['answer'], 'Only your own membership data is available.')

if __name__=='__main__': unittest.main()
