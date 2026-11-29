"""Local Python demo, not the production Express/JWT backend. Run: python server.py."""
import json
import logging
import math
import mimetypes
import secrets
import time
from collections import defaultdict, deque
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import RLock
from urllib.parse import parse_qs, urlsplit
from datetime import date
from domain import TABLES, AS_OF, appointments, chat, index, loyalty, purchased_packages

HOST, PORT = '127.0.0.1', 8080
API = '/api/v1'
CLIENT_DIR = Path(__file__).resolve().parents[2] / 'client'
SESSIONS, CONVERSATIONS = {}, {}
LIMITS = defaultdict(deque)
LOCK = RLock()
SESSION_TTL, CONVERSATION_TTL, HISTORY_LIMIT = 8*3600, 1800, 20
USER_LIMIT, LOGIN_LIMIT = 300, 10
LOGGER = logging.getLogger('fitlife.assistant')
mimetypes.add_type('text/javascript', '.js')

ERROR_VI = {
    'VALIDATION_ERROR': 'Dữ liệu gửi lên không hợp lệ.',
    'UNAUTHENTICATED': 'Vui lòng đăng nhập.',
    'TOKEN_EXPIRED': 'Phiên đăng nhập đã hết hạn.',
    'INVALID_CREDENTIALS': 'Email hoặc mật khẩu không đúng.',
    'ACCOUNT_DISABLED': 'Tài khoản đã bị vô hiệu hóa.',
    'FORBIDDEN': 'Bạn không có quyền thực hiện yêu cầu này.',
    'NOT_FOUND': 'Không tìm thấy tài nguyên.',
    'RATE_LIMITED': 'Quá nhiều yêu cầu. Vui lòng thử lại sau.',
    'UNSUPPORTED_MEDIA_TYPE': 'Yêu cầu phải sử dụng JSON.',
    'BAD_REQUEST': 'Không đọc được nội dung yêu cầu.',
    'INTERNAL_ERROR': 'Đã xảy ra lỗi hệ thống.',
}

VALIDATION_VI = {
    'Login accepts only email and password.': 'Đăng nhập chỉ chấp nhận email và mật khẩu. Hãy tải lại trang bằng Ctrl+Shift+R nếu bạn vừa cập nhật code.',
    'Required string.': 'Vui lòng nhập giá trị cho trường này.',
    'Message must contain 1–500 characters.': 'Câu hỏi phải có từ 1 đến 500 ký tự và không được chỉ chứa khoảng trắng.',
    'Use vi or en.': 'Ngôn ngữ phải là vi hoặc en.',
    'Positive integer required.': 'Mã hội thoại phải là số nguyên dương.',
    'Unknown fields, including identity overrides, are not accepted.': 'Yêu cầu chat chỉ chấp nhận message, language và conversationId; không được gửi thông tin định danh.',
    'Invalid enum.': 'Giá trị trạng thái hoặc loại không hợp lệ.',
    'Invalid date.': 'Ngày phải theo định dạng YYYY-MM-DD.',
    'Invalid pagination.': 'Trang phải từ 1 trở lên; số dòng mỗi trang phải từ 1 đến 100.',
    'Identity fields are not accepted.': 'Không được gửi thông tin định danh trong truy vấn này.',
}


class ApiFailure(Exception):
    def __init__(self,status,code,message,details=None,retry=None):
        self.status,self.code,self.message,self.details,self.retry=status,code,message,details or [],retry


def validation(field,message):
    raise ApiFailure(422,'VALIDATION_ERROR',message,[dict(field=field,code='INVALID',message=message)])


class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(CLIENT_DIR),**kwargs)

    def log_message(self,*args): pass

    def list_directory(self,path):
        self.send_error(404)
        return None

    def end_headers(self):
        # Local development serves frequently edited HTML and ES modules.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def respond(self,status,data=None,retry=None):
        if status >= 400 and self.headers.get('Accept-Language', 'en').lower().startswith('vi'):
            error = data['error']
            error['message'] = ERROR_VI.get(error['code'], ERROR_VI['INTERNAL_ERROR'])
            for detail in error['details']:
                detail['message'] = VALIDATION_VI.get(detail['message'], ERROR_VI['VALIDATION_ERROR'])
                if detail['field'] == 'email' and detail['message'] == VALIDATION_VI['Required string.']:
                    detail['message'] = 'Vui lòng nhập email đăng nhập.'
                elif detail['field'] == 'password' and detail['message'] == VALIDATION_VI['Required string.']:
                    detail['message'] = 'Vui lòng nhập mật khẩu.'
            if error['code'] == 'VALIDATION_ERROR' and error['details']:
                error['message'] = error['details'][0]['message']
        body=b'' if status==204 else json.dumps(data,ensure_ascii=False).encode('utf-8')
        error = data.get('error', {}) if isinstance(data, dict) else {}
        LOGGER.info('requestId=%s method=%s path=%s status=%s code=%s fields=%s',
                    self.request_id, self.command, urlsplit(self.path).path, status,
                    error.get('code', ''), ','.join(d.get('field', '') for d in error.get('details', [])))
        self.send_response(status)
        self.send_header('X-Request-Id',self.request_id)
        self.send_header('X-Content-Type-Options','nosniff')
        if status!=204: self.send_header('Content-Type','application/json; charset=utf-8')
        if retry is not None: self.send_header('Retry-After',str(retry))
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        if body: self.wfile.write(body)

    def body(self):
        if not self.headers.get('Content-Type','').lower().startswith('application/json'):
            raise ApiFailure(415,'UNSUPPORTED_MEDIA_TYPE','JSON required.')
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=1024*1024: raise ValueError()
            data=json.loads(self.rfile.read(length))
            if not isinstance(data,dict): raise ValueError()
            return data
        except (ValueError,UnicodeDecodeError):
            raise ApiFailure(400,'BAD_REQUEST','Invalid JSON body.')

    def rate_limit(self,key,limit):
        now=time.monotonic()
        with LOCK:
            queue=LIMITS[key]
            while queue and queue[0]<=now-60: queue.popleft()
            if len(queue)>=limit:
                raise ApiFailure(429,'RATE_LIMITED','Too many requests.',retry=max(1,math.ceil(60-now+queue[0])))
            queue.append(now)

    def authenticate(self):
        scheme,_,token=self.headers.get('Authorization','').partition(' ')
        with LOCK:
            session=SESSIONS.get(token) if scheme.lower()=='bearer' else None
            if not session: raise ApiFailure(401,'UNAUTHENTICATED','Please log in.')
            if session['expiresAt']<=time.time():
                raise ApiFailure(401,'TOKEN_EXPIRED','Session expired.')
        self.rate_limit(('user',session['user']['accountId']),USER_LIMIT)
        return token,session

    def do_GET(self):
        if not urlsplit(self.path).path.startswith('/api/'):
            return super().do_GET()
        self.dispatch()

    def do_POST(self): self.dispatch()
    def do_DELETE(self): self.dispatch()

    def dispatch(self):
        self.request_id=secrets.token_hex(16)
        try:
            self.route()
        except ApiFailure as error:
            self.respond(error.status,dict(error=dict(code=error.code,message=error.message,details=error.details,requestId=self.request_id)),error.retry)
        except Exception:
            self.respond(500,dict(error=dict(code='INTERNAL_ERROR',message='Unexpected error.',details=[],requestId=self.request_id)))

    def route(self):
        parsed=urlsplit(self.path)
        path=parsed.path
        query=parse_qs(parsed.query)
        if self.command in ('POST','DELETE'):
            origin=self.headers.get('Origin')
            allowed={f'http://{host}:{self.server.server_port}' for host in ('127.0.0.1','localhost')}
            if origin and origin not in allowed: raise ApiFailure(403,'FORBIDDEN','Invalid origin.')
        if path==API+'/auth/login' and self.command=='POST':
            self.rate_limit(('login',self.client_address[0]),LOGIN_LIMIT)
            body=self.body()
            if set(body)-{'email','password'}: validation('body','Login accepts only email and password.')
            for field in ('email','password'):
                if not isinstance(body.get(field),str) or not body[field].strip(): validation(field,'Required string.')
            account=next((a for a in TABLES['ACCOUNT'] if a['Role']=='Member' and a['Email'].lower()==body['email'].lower()),None)
            if not account or body['password']!='demo123': raise ApiFailure(401,'INVALID_CREDENTIALS','Invalid email or password.')
            if account['Status']!='Active': raise ApiFailure(403,'ACCOUNT_DISABLED','Account disabled.')
            member=next(m for m in TABLES['MEMBER'] if m['AccountID']==account['AccountID'])
            user=dict(accountId=account['AccountID'],role='MEMBER',personId=member['MemberID'],fullName=member['FullName'],branchId=None,branchName=None)
            token=secrets.token_urlsafe(32)
            with LOCK:
                now=time.time()
                # Keep expired tokens briefly to return TOKEN_EXPIRED; bound memory afterwards.
                for key,value in list(SESSIONS.items()):
                    if value['expiresAt']<now-SESSION_TTL: del SESSIONS[key]
                SESSIONS[token]=dict(user=user,expiresAt=now+SESSION_TTL)
            return self.respond(200,dict(data=dict(accessToken=token,tokenType='Bearer',expiresIn=SESSION_TTL,user=user)))
        token,session=self.authenticate()
        user=session['user']
        if path==API+'/auth/me' and self.command=='GET': return self.respond(200,dict(data=user))
        if path==API+'/auth/logout' and self.command=='POST':
            with LOCK:
                SESSIONS.pop(token,None)
                for key,value in list(CONVERSATIONS.items()):
                    if value['owner']==user['personId']: del CONVERSATIONS[key]
            return self.respond(204)
        if user['role']!='MEMBER': raise ApiFailure(403,'FORBIDDEN','Members only.')
        member_id=user['personId']
        # Identity can never be overridden via body or query.
        if set(query)&{'memberId','member_id','personId','accountId','userId'}: validation('query','Identity fields are not accepted.')
        if self.command=='GET':
            if path==API+'/members/me':
                member=index('MEMBER','MemberID')[member_id]
                return self.respond(200,dict(data=dict(memberId=member_id,fullName=member['FullName'],phone=member['PhoneNumber'],gender=member['Gender'],dateOfBirth=member['DateOfBirth'],registeredDate=member['RegisteredDate'],**loyalty(member_id))))
            if path==API+'/members/me/loyalty': return self.respond(200,dict(data=loyalty(member_id)))
            if path==API+'/members/me/purchased-packages':
                rows=purchased_packages(member_id)
                for name,allowed in [('state',{'VALID','EXPIRED','USED_UP'}),('packageType',{'GYM','PT','GROUP_CLASS','SPA'})]:
                    if name in query and query[name][0] not in allowed: validation(name,'Invalid enum.')
                if 'state' in query: rows=[r for r in rows if r['state']==query['state'][0]]
                if 'packageType' in query: rows=[r for r in rows if r['package']['packageType']==query['packageType'][0]]
                return self.respond(200,self.paginate(rows,query))
            if path==API+'/purchased-packages':
                raise ApiFailure(403,'FORBIDDEN','Package management is restricted to managers and admins.')
            if path.startswith(API+'/purchased-packages/'):
                try:
                    package_id=int(path.rsplit('/',1)[1])
                    if package_id<=0: raise ValueError()
                except ValueError: validation('purchasedPackageId','Positive integer required.')
                row=next((r for r in purchased_packages(member_id) if r['purchasedPackageId']==package_id),None)
                if row is None: raise ApiFailure(404,'NOT_FOUND','Purchased package not found.')
                return self.respond(200,dict(data=row))
            if path==API+'/pt-appointments':
                rows=appointments(member_id)
                if 'status' in query:
                    if query['status'][0] not in {'BOOKED','COMPLETED','CANCELLED'}: validation('status','Invalid enum.')
                    rows=[r for r in rows if r['status']==query['status'][0]]
                for field in ('from','to'):
                    if field in query:
                        try: datetime_value=date.fromisoformat(query[field][0])
                        except ValueError: validation(field,'Invalid date.')
                        rows=[r for r in rows if (r['date']>=datetime_value.isoformat() if field=='from' else r['date']<=datetime_value.isoformat())]
                return self.respond(200,self.paginate(rows,query))
        if path==API+'/ai/chat' and self.command=='POST':
            body=self.body()
            if set(body)-{'message','conversationId','language'}: validation('body','Unknown fields, including identity overrides, are not accepted.')
            message=body.get('message')
            if not isinstance(message,str) or not message.strip() or len(message)>500: validation('message','Message must contain 1–500 characters.')
            if body.get('language') not in ('vi','en'): validation('language','Use vi or en.')
            cid=body.get('conversationId')
            if 'conversationId' in body and (type(cid) is not int or cid<=0): validation('conversationId','Positive integer required.')
            with LOCK:
                self.cleanup_conversations()
                if cid is not None: conversation=self.owned_conversation(cid,member_id)
                else:
                    cid=secrets.randbelow(2**31-1)+1
                    while cid in CONVERSATIONS: cid=secrets.randbelow(2**31-1)+1
                    conversation=dict(owner=member_id,expiresAt=time.time()+CONVERSATION_TTL,history=[])
                    CONVERSATIONS[cid]=conversation
                result=chat(member_id,message,body['language'])
                result['conversationId']=cid
                conversation['history']=(conversation['history']+[dict(message=message,answer=result['answer'])])[-HISTORY_LIMIT:]
                conversation['expiresAt']=time.time()+CONVERSATION_TTL
            return self.respond(200,dict(data=result))
        prefix=API+'/ai/conversations/'
        if path.startswith(prefix) and self.command=='DELETE':
            try:
                cid=int(path[len(prefix):])
                if cid<=0: raise ValueError()
            except ValueError: validation('conversationId','Positive integer required.')
            with LOCK:
                self.cleanup_conversations()
                self.owned_conversation(cid,member_id)
                del CONVERSATIONS[cid]
            return self.respond(204)
        raise ApiFailure(404,'NOT_FOUND','Endpoint not found.')

    def paginate(self,rows,query):
        try:
            page=int(query.get('page',['1'])[0]); size=int(query.get('pageSize',['20'])[0])
            if page<1 or not 1<=size<=100: raise ValueError()
        except ValueError: validation('page','Invalid pagination.')
        return dict(data=rows[(page-1)*size:page*size],meta=dict(page=page,pageSize=size,totalItems=len(rows),totalPages=math.ceil(len(rows)/size)))

    def cleanup_conversations(self):
        now=time.time()
        for cid,c in list(CONVERSATIONS.items()):
            if c['expiresAt']<=now: del CONVERSATIONS[cid]

    def owned_conversation(self,cid,member_id):
        c=CONVERSATIONS.get(cid)
        if c is None: raise ApiFailure(404,'NOT_FOUND','Conversation not found.')
        if c['owner']!=member_id: raise ApiFailure(403,'FORBIDDEN','Conversation belongs to another member.')
        return c


if __name__=='__main__':
    logging.basicConfig(level=logging.INFO)
    with ThreadingHTTPServer((HOST, PORT), Handler) as server:
        host, port = server.server_address
        print(f'FITLife assistant demo login http://{host}:{port}/', flush=True)
        server.serve_forever()
