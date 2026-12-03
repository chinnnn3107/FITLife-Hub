'use strict';
const { validation } = require('../shared/errors');

const CODE_BY_ZOD = {
  invalid_type: 'INVALID_TYPE',
  invalid_format: 'INVALID_FORMAT',
  too_small: 'OUT_OF_RANGE',
  too_big: 'OUT_OF_RANGE',
  invalid_value: 'INVALID_VALUE',
};

// B011: the rule texts of the schemas are in English. A request in Vietnamese (the default) gets these instead.
// A new rule text missing here falls back to the general text of its zod code below.
const VIETNAMESE = {
  'The password must have at least 8 characters.': 'Mật khẩu phải có ít nhất 8 ký tự.',
  'The password must have at most 72 characters.': 'Mật khẩu chỉ được có tối đa 72 ký tự.',
  'The password must contain a letter.': 'Mật khẩu phải có ít nhất một chữ cái.',
  'The password must contain a digit.': 'Mật khẩu phải có ít nhất một chữ số.',
  'Phone number must have 9-15 digits, with an optional +.': 'Số điện thoại phải có 9-15 chữ số, có thể bắt đầu bằng +.',
  'Phone number must have 9-15 digits.': 'Số điện thoại phải có 9-15 chữ số.',
  'Phone number must have 8-15 digits or the characters + ( ) . - and spaces.':
    'Số điện thoại phải có 8-15 chữ số, chỉ được thêm các ký tự + ( ) . - và khoảng trắng.',
  'National ID (CCCD) must have 12 digits.': 'Số CCCD phải có đúng 12 chữ số.',
  'Date of birth must be a past date.': 'Ngày sinh phải là một ngày trong quá khứ.',
  'Send at least one field.': 'Cần gửi ít nhất một thông tin.',
  'Send at least one value.': 'Cần gửi ít nhất một chỉ số.',
  'Provide at least one field': 'Cần gửi ít nhất một thông tin.',
  'Use yyyy-MM-dd.': 'Ngày phải có dạng yyyy-MM-dd.',
  'Use the format YYYY-MM-DD.': 'Ngày phải có dạng yyyy-MM-dd.',
  'Use the format yyyy-MM.': 'Tháng phải có dạng yyyy-MM.',
  'Use the format HH:mm.': 'Giờ phải có dạng HH:mm.',
  'from must not be after to.': 'Ngày bắt đầu không được sau ngày kết thúc.',
  '"from" must not be after "to".': 'Ngày bắt đầu không được sau ngày kết thúc.',
  'Opening time must be before closing time (BRA-02).': 'Giờ mở cửa phải trước giờ đóng cửa (BRA-02).',
  'The start time must be before the end time.': 'Giờ bắt đầu phải trước giờ kết thúc.',
  'Give className or groupClassCategoryId.': 'Cần nhập tên lớp hoặc chọn loại lớp.',
  'Send memberId (QR code) or phone.': 'Cần quét mã QR của hội viên hoặc nhập số điện thoại.',
  'A PT needs a session commission (0 or more).': 'PT cần có hoa hồng mỗi buổi (từ 0 trở lên).',
  'Only a PT has a session commission.': 'Chỉ PT mới có hoa hồng mỗi buổi.',
  'Send sessionCommission only with role PT.': 'Chỉ nhập hoa hồng mỗi buổi khi vai trò là PT.',
  'Choose memberId or newMember': 'Chọn một hội viên hiện có hoặc nhập khách mới.',
  'Sessions are required only for PT and Spa': 'Chỉ gói PT và Spa mới có số buổi, và hai gói này bắt buộc có số buổi.',
  'HTTPS URL required': 'Đường dẫn phải bắt đầu bằng https://.',
};

// The general Vietnamese text of a zod issue. issue.input is the value sent (reportInput), undefined when missing.
function generalVietnamese(issue) {
  if (issue.code === 'invalid_type') {
    if (issue.input === undefined) return 'Trường này là bắt buộc.';
    return 'Sai kiểu dữ liệu.';
  }
  if (issue.code === 'too_small') {
    if (issue.origin === 'string') {
      if (issue.minimum === 1) return 'Không được để trống.';
      return 'Phải có ít nhất ' + issue.minimum + ' ký tự.';
    }
    if (issue.origin === 'array' || issue.origin === 'set') return 'Phải có ít nhất ' + issue.minimum + ' mục.';
    if (issue.origin === 'number' || issue.origin === 'int' || issue.origin === 'bigint') {
      if (issue.inclusive) return 'Phải lớn hơn hoặc bằng ' + issue.minimum + '.';
      return 'Phải lớn hơn ' + issue.minimum + '.';
    }
    return 'Giá trị quá nhỏ.';
  }
  if (issue.code === 'too_big') {
    if (issue.origin === 'string') return 'Chỉ được có tối đa ' + issue.maximum + ' ký tự.';
    if (issue.origin === 'array' || issue.origin === 'set') return 'Chỉ được có tối đa ' + issue.maximum + ' mục.';
    if (issue.origin === 'number' || issue.origin === 'int' || issue.origin === 'bigint') {
      if (issue.inclusive) return 'Phải nhỏ hơn hoặc bằng ' + issue.maximum + '.';
      return 'Phải nhỏ hơn ' + issue.maximum + '.';
    }
    return 'Giá trị quá lớn.';
  }
  if (issue.code === 'invalid_format') {
    if (issue.format === 'email') return 'Email không hợp lệ.';
    if (issue.format === 'date') return 'Ngày không hợp lệ (dạng yyyy-MM-dd).';
    return 'Sai định dạng.';
  }
  if (issue.code === 'invalid_value') return 'Giá trị không nằm trong danh sách cho phép.';
  return 'Giá trị không hợp lệ.';
}

// The rule text in the language of the request (middleware/language.js).
function issueMessage(issue, lang) {
  if (lang === 'en') return issue.message;
  return VIETNAMESE[issue.message] || generalVietnamese(issue);
}

/**
 * validate({ params, query, body }) -> middleware. Each value is a zod schema.
 * Parsed (coerced, unknown keys stripped) values replace req.params and req.body;
 * the parsed query goes to req.validatedQuery (Express 5 makes req.query read-only).
 * Failures become 422 VALIDATION_ERROR with details: [{ field, code, message }].
 */
function validate(schemas) {
  return (req, _res, next) => {
    const details = [];
    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {}, { reportInput: true });
      if (result.success) {
        if (part === 'query') req.validatedQuery = result.data;
        else req[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.join('.'),
            code: CODE_BY_ZOD[issue.code] || 'INVALID_VALUE',
            message: issueMessage(issue, req.lang),
          });
        }
      }
    }
    if (details.length) return next(validation(details));
    next();
  };
}

module.exports = { validate };
