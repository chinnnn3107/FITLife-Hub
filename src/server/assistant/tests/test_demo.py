"""Exercise the HTTP parser/handler in memory; FITLIFE_HTTP_TESTS=1 uses real TCP."""
from copy import deepcopy
from decimal import Decimal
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
        from pathlib import Path
        import re
        expected = {'packages':'PackageTool', 'remaining':'MyMembershipTool',
                    'points':'MyMembershipTool', 'pt':'MyMembershipTool',
                    'yoga':'YogaScheduleTool', 'branches':'ClubInfoTool',
                    'products':'ProductTool', 'tiers':'TierTool', 'promotions':'FaqTool'}
        for language in ('vi', 'en'):
            path = Path(__file__).resolve().parents[3] / f'client/js/i18n/{language}.js'
            block = path.read_text(encoding='utf-8').split('    suggestions: {', 1)[1].split('    },', 1)[0]
            questions = dict(re.findall(r"(\w+): '([^']+)'", block))
            self.assertEqual(set(questions), set(expected))
            for key, question in questions.items():
                with self.subTest(language=language, question=question):
                    result = domain.chat(1, question, language)
                    self.assertFalse(result['isRefused'])
                    self.assertEqual(result['toolsUsed'], [expected[key]])
                    self.assertTrue(result['answer'])

    def test_keyword_regressions(self):
        cases=[('Gói 3 tháng giá bao nhiêu?','PackageTool'),('Goi 3 thang gia bao nhieu?','PackageTool'),('Tháng này có khuyến mãi không?','FaqTool'),('Em tên Huy, gói tập giá bao nhiêu?','PackageTool'),('Em ten Huy',''),('Please suggest an option',''),('How much is a water bottle?','ProductTool'),('How do I view my bookings?','MyMembershipTool'),('Hạng Gold có quyền lợi gì?','TierTool'),('Tôi còn bao nhiêu điểm?','MyMembershipTool')]
        for message,tool in cases:
            with self.subTest(message=message):
                r=domain.chat(1,message,'vi')
                self.assertFalse(r['isRefused'])
                self.assertEqual(r['source'],'FALLBACK')
                self.assertEqual(r['toolsUsed'],[tool] if tool else [])
        for message in ['Hủy lịch PT giúp tôi','Huy lich PT giup toi','Cancel my PT appointment','Book a PT session','Xóa lịch của tôi','Show another member data','Update my phone','Dang ky goi giup toi','Huy PT giup toi']:
            with self.subTest(message=message): self.assertTrue(domain.chat(1,message)['isRefused'])

    def test_spa_used_sessions_and_composite_join(self):
        rows={r['subscriptionId']:r for r in domain.subscriptions(1)}
        self.assertEqual(rows[2]['package']['type'],'PT')
        self.assertEqual(rows[4]['package']['type'],'SPA')
        self.assertEqual(rows[4]['sessions']-rows[4]['sessionsUsed'],3)
        self.assertIn('3 sessions remaining',domain.chat(1,'my benefits','en')['answer'])
        self.assertEqual(sum(a['Status']=='Completed' for a in domain.TABLES['PT_APPOINTMENT']),2)
        self.assertTrue(all('Status' not in s for s in domain.TABLES['SUBSCRIPTION']))

    def test_status_precedence_and_future_start(self):
        s=deepcopy(domain.TABLES['SUBSCRIPTION'][4])
        self.assertEqual(domain.subscription_status(s),'OutOfSessions')
        s['UsedSessions']=1
        self.assertEqual(domain.subscription_status(s),'Expired')
        s.update(StartDate='2027-01-01',EndDate='2027-04-01')
        self.assertEqual(domain.subscription_status(s),'Valid')
        self.assertEqual({r['status'] for r in domain.subscriptions(2)},{'EXPIRED','OUT_OF_SESSIONS'})

    def test_loyalty_invoice_source_and_rounding(self):
        self.assertEqual(domain.loyalty(1)['cyclePoints'],93)
        tables=deepcopy(domain.TABLES)
        tables['INVOICE'][0]['TierDiscountPercent']=5
        tables['INVOICE_LINE'][0]['UnitPriceAtSale']=199999
        with patch.object(domain,'TABLES',tables): self.assertEqual(domain.loyalty(1)['cyclePoints'],79)

    def test_faq_approval(self):
        self.assertNotIn('UNAPPROVED',domain.chat(1,'promotions','en')['answer'])
        with patch.object(domain,'KB',[e for e in domain.KB if e['approvalStatus']!='Approved']):
            self.assertNotIn('UNAPPROVED',domain.chat(1,'promotions','en')['answer'])

    def test_answers_follow_fixture(self):
        tables=deepcopy(domain.TABLES)
        tables['PACKAGE'][0]['Price']=123456
        tables['PRODUCT_VARIANT'][0]['Price']=234567
        tables['BRANCH'][0]['OpenTime']='05:30'
        tables['MEMBER_TIER'][0]['DiscountPercent']=1
        with patch.object(domain,'TABLES',tables):
            for question,value in [('package','123,456'),('water bottle','234,567'),('branch','05:30'),('tier','1%')]:
                self.assertIn(value,domain.chat(1,question,'en')['answer'])

    def test_yoga_and_member_isolation(self):
        self.assertIn('Yoga: 2026-11-13',domain.chat(1,'my bookings','en')['answer'])
        self.assertNotIn('Yoga:',domain.chat(2,'my bookings','en')['answer'])
        self.assertEqual(domain.appointments(2),[])

    def test_fixture_schema_keys_and_references(self):
        from pathlib import Path
        from xml.etree import ElementTree as E
        from zipfile import ZipFile
        doc=Path(__file__).resolve().parents[4]/'docs/analysis and design/FITLife_Conceptual_And_Logical_Design_v1.1.docx'
        root=E.fromstring(ZipFile(doc).read('word/document.xml'))
        ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
        paragraphs=[''.join(t.text or '' for t in p.findall('.//w:t',ns)) for p in root.findall('.//w:p',ns)]
        for name,rows in domain.TABLES.items():
            i=next(i for i,line in enumerate(paragraphs) if line==name and i+1<len(paragraphs) and ', ' in paragraphs[i+1])
            columns=set(paragraphs[i+1].split(', '))
            for row in rows:
                self.assertEqual(set(row),columns,name)
                for key,value in row.items():
                    if key.endswith('ID') and key != 'NationalID' and value is not None: self.assertTrue(type(value) is int and value>0,(name,key))
        keys={'BRANCH_AMENITY':('BranchID','AmenityID'),'INVOICE_LINE':('InvoiceID','LineID')}
        for table,rows in domain.TABLES.items():
            key=keys.get(table,(next(iter(rows[0])),)) if rows else ()
            self.assertEqual(len(rows),len({tuple(r[k] for k in key) for r in rows}),table)
        refs={'AccountID':('ACCOUNT','AccountID'),'MemberID':('MEMBER','MemberID'),'TierID':('MEMBER_TIER','TierID'),'InvoiceID':('INVOICE','InvoiceID'),'PackageID':('PACKAGE','PackageID'),'VariantID':('PRODUCT_VARIANT','VariantID'),'ProductID':('PRODUCT','ProductID'),'BranchID':('BRANCH','BranchID'),'ManagerID':('EMPLOYEE','EmployeeID'),'CreatedByID':('EMPLOYEE','EmployeeID'),'SellerID':('EMPLOYEE','EmployeeID'),'TrainerID':('EMPLOYEE','EmployeeID'),'CoachID':('EMPLOYEE','EmployeeID'),'SubscriptionID':('SUBSCRIPTION','SubscriptionID'),'TimeSlotID':('TIME_SLOT','TimeSlotID'),'PTAssignmentID':('PT_ASSIGNMENT','PTAssignmentID'),'YogaClassID':('YOGA_CLASS','YogaClassID'),'YogaClassScheduleID':('YOGA_CLASS_SCHEDULE','YogaClassScheduleID'),'YogaSessionID':('YOGA_SESSION','YogaSessionID'),'AmenityID':('AMENITY','AmenityID')}
        for name,rows in domain.TABLES.items():
            for r in rows:
                for field,(table,key) in refs.items():
                    if field in r and r[field] is not None: self.assertIn(r[field],domain.index(table,key),(name,field))
        lines={(r['InvoiceID'],r['LineID']) for r in domain.TABLES['INVOICE_LINE']}
        for s in domain.TABLES['SUBSCRIPTION']:
            self.assertIn((s['InvoiceID'],s['LineID']),lines)
            self.assertGreaterEqual(s['UsedSessions'],0)
            self.assertTrue(s['UsedSessions']<=s['TotalSessions'] if s['TotalSessions'] is not None else s['UsedSessions']==0)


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
        for path in ['/members/me','/members/me/subscriptions?status=VALID','/members/me/loyalty','/pt-appointments?status=BOOKED&from=2026-11-12&pageSize=5']:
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
            r=data['data']; self.assertEqual(set(r),{'conversationId','answer','source','toolsUsed','isRefused','suggestedAction'})
            self.assertEqual(r['source'],'FALLBACK'); self.assertEqual(r['isRefused'],refused)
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
        rows=self.request('GET','/members/me/subscriptions?type=SPA',token=self.token)[1]['data']
        self.assertEqual(len(rows),1); self.assertEqual(rows[0]['sessionsUsed'],2)
        data=self.request('GET','/pt-appointments?status=BOOKED&pageSize=1',token=self.token)[1]
        self.assertEqual(data['meta']['totalItems'],1)
        self.assertEqual(self.request('GET','/pt-appointments?page=-1',token=self.token)[0],422)
        self.assertEqual(self.request('GET','/members/me/subscriptions?status=ConHan',token=self.token)[0],422)

if __name__=='__main__': unittest.main()
