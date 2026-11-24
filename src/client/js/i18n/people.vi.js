/**
 * Văn bản tiếng Việt của các màn hình nhân sự (S3-15), theo câu chữ của UI/UX Prototype.
 * Cùng khóa với people.en.js. Dùng t('people.<...>').
 */
export default {
  // Tab "Nhân sự" (accountsPanel)
  staff: {
    pageTitle: 'Nhân sự · FITLife Quản lý',
    eyebrow: 'Quản lý / Admin · Toàn hệ thống',
    title: 'Nhân sự',
    intro:
      'Màn hình dùng chung cho Branch Manager và Admin; dữ liệu và thao tác giới hạn theo phạm vi phân quyền (Admin kế thừa mọi use case của Manager).',
    kpis: 'Số nhân viên',
    kpiWorking: 'Nhân viên đang làm việc',
    kpiWorkingMeta: 'Toàn hệ thống',
    kpiPt: 'Personal Trainer',
    kpiReceptionist: 'Lễ tân',
    kpiLeft: 'Đã nghỉ việc (Left)',
    kpiLeftMeta: 'Giữ lịch sử, tài khoản bị khóa',
    profilesTitle: 'Hồ sơ nhân viên & phân công chi nhánh',
    profilesSub:
      'Chỉ Admin tạo, sửa, điều chuyển, khóa và chấm dứt tài khoản nhân viên; mỗi chi nhánh có tối đa một Branch Manager.',
    add: '+ Thêm nhân viên',
    searchLabel: 'Tìm theo tên, email, SĐT hoặc mã',
    searchPlaceholder: 'Tìm tài khoản…',
    empty: 'Không có tài khoản phù hợp.',
    historyTitle: 'Lịch sử phân công chi nhánh',
    historySub: 'Mỗi nhân viên có tối đa một phân công hiệu lực tại một thời điểm',
    active: 'Đang hiệu lực',
    allBranches: 'Toàn hệ thống',
    notAssigned: 'Chưa phân công',
    since: 'từ {date}',
    working: 'Đang làm việc',
    left: 'Đã nghỉ việc',
    leftSince: 'Nghỉ từ {date}',
    accountActive: 'Đang hoạt động',
    accountLocked: 'Bị khóa',
    historyOnly: 'Chỉ xem lịch sử',
    confirm: 'Xác nhận',
    cols: {
      account: 'Tài khoản',
      role: 'Vai trò',
      branch: 'Chi nhánh',
      workStatus: 'Trạng thái làm việc',
      actions: 'Thao tác',
      employee: 'Nhân viên',
      start: 'Bắt đầu',
      end: 'Kết thúc',
    },
    actions: {
      edit: 'Sửa',
      transfer: 'Điều chuyển',
      lock: 'Khóa',
      unlock: 'Mở khóa',
      terminate: 'Chấm dứt',
    },
    fields: {
      fullName: 'Họ tên',
      email: 'Email (tên đăng nhập)',
      phoneNumber: 'Số điện thoại',
      role: 'Vai trò',
      hireDate: 'Ngày vào làm',
      branch: 'Chi nhánh phân công từ ngày vào làm',
      baseSalary: 'Lương cơ bản / tháng (VND)',
      sessionCommission: 'Hoa hồng mỗi buổi PT (VND, chỉ PT)',
      newBranch: 'Chi nhánh mới',
      startDate: 'Ngày bắt đầu phân công mới',
      terminationDate: 'Ngày chấm dứt (ngày đầu tiên nhân viên không còn làm việc)',
    },
    addTitle: 'Thêm nhân viên',
    addNote:
      'Hệ thống tạo tài khoản (email là tên đăng nhập, mật khẩu khởi tạo chỉ lưu dạng hash), hồ sơ nhân viên “đang làm việc” và phân công chi nhánh bắt đầu từ ngày vào làm. Instructor không có lịch làm việc: làm việc khi được giao phiên lớp nhóm.',
    addConfirm: 'Tạo nhân viên',
    added: 'Đã tạo tài khoản nhân viên.',
    editTitle: 'Cập nhật hồ sơ nhân viên',
    editNote: 'Đổi vai trò cũng đổi vai trò của tài khoản trong cùng một giao dịch. Khi đổi sang PT, nhập hoa hồng mỗi buổi.',
    editConfirm: 'Lưu hồ sơ',
    edited: 'Đã cập nhật hồ sơ nhân viên.',
    transferTitle: 'Điều chuyển chi nhánh',
    // "\n" starts a new line in the dialog.
    transferNote:
      '{name} · {role}\n' +
      'Hiện tại: {current}\n\n' +
      'Phân công hiện tại kết thúc trước ngày bắt đầu mới; lịch làm việc tại chi nhánh cũ từ ngày đó bị hủy (các buổi PT đã đặt bị hủy bởi hệ thống và hoàn lại buổi). Lịch sử phân công được giữ.',
    transferConfirm: 'Lưu phân công',
    transferred: 'Đã lưu phân công mới. {schedules} lịch làm và {appointments} buổi PT tại chi nhánh cũ đã được xử lý.',
    terminateTitle: 'Chấm dứt hợp đồng · {name}',
    terminateNote:
      '{role}. Trạng thái sẽ chuyển Đang làm việc → Left.\n\n' +
      '• Phân công chi nhánh đang hiệu lực: {assignment}\n' +
      '• Lịch làm đã lên lịch sắp tới: {schedules}\n' +
      '• Buổi PT đã đặt sắp tới: {appointments}\n\n' +
      'Tài khoản sẽ bị khóa và phiên đăng nhập bị thu hồi; hệ thống kết thúc phân công, hủy các buổi đã đặt từ ngày chấm dứt (hoàn lại buổi) và hủy lịch làm. Mọi lịch sử được giữ.',
    terminateConfirm: 'Xác nhận chấm dứt',
    terminated: 'Đã chấm dứt hợp đồng {name}. Tài khoản bị khóa.',
    lockTitle: 'Khóa tài khoản nhân viên',
    lockNote: 'Active → bị khóa; các phiên đăng nhập đang mở bị thu hồi.',
    unlockTitle: 'Mở khóa tài khoản',
    unlockNote: 'Bị khóa → Active.',
    accountSaved: 'Đã cập nhật trạng thái tài khoản.',
  },
};
