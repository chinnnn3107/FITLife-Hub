# PA5 – Phân công task (BẢN NHÁP)

> **Trạng thái:** kế hoạch tạm, lập ngày 28/11/2026 dựa trên đề **PA5 của khóa trước** (CSC10011). **Chưa phải đề chính thức**, sẽ sửa lại khi có đề trên Moodle.
> **Khung thời gian giả định:** Sprint 5, 30/11 – 13/12/2026. Mọi deadline bên dưới là mốc nội bộ.
> Mã `S5-xx` trùng với title trên Jira.
> Jira (Sprint 5): S5-01 = SCRUM-112, S5-02 = SCRUM-110, S5-03 = SCRUM-111, S5-04 to S5-07 = SCRUM-113 to SCRUM-116, S5-08 to S5-34 = SCRUM-119 to SCRUM-145. The member QR code and the Member account lock screen are implemented in Sprint 4.

## 1. Yêu cầu theo đề khóa trước

| Phần | Điểm | Nội dung |
| --- | :---: | --- |
| a. Automated testing | 10 | Katalon Studio, ≥ 2 use case, mỗi use case ≥ 2 scenario (**nhóm làm cả 54 use case**, xem 3.2). 1 tài liệu ghi tên test case, script, kết quả Passed/Failed |
| b. Presentation | 80 | 15 phút (gồm demo) + 10 phút Q&A, khoảng 20 slide, mỗi người nói ≥ 3 phút. Chấm: content, delivery, **AI model**, demo |
| c. Final submission | 10 | Toàn bộ tài liệu + source code, nén zip |

Nội dung bắt buộc của bài thuyết trình: problem statement, product position statement, users/market; cấu trúc nhóm và trách nhiệm; use-case model và NFR; kiến trúc và công nghệ; **thí nghiệm đánh giá model**; demo một kịch bản chính.

## 2. Hiện trạng cuối Sprint 4 (Jira ngày 28/11)

- **AI assistant là rủi ro lớn nhất.** UC 2.38 / 2.39 mới có demo Python chạy fallback trên mock data, backend Express chưa có endpoint AI và chưa gọi LLM. Hiện chưa có gì để đánh giá model.
- **Thiếu khác (rà code `dev` ngày 28/11):** QR code trên trang member chỉ là hình trang trí, chưa có `GET /members/me/qr-code` (Hiền làm ở sprint 4); Admin chưa có màn hình khóa tài khoản member (Hiền làm ở sprint 4). Màn hình quên/đổi mật khẩu đang chờ merge ở PR #84.
- Tài liệu prompt & guardrail (SCRUM-109) đang In Review.
- Chưa Done: S4-05 Test Plan, S4-06C/D, S4-07, S4-09, S4-10, S4-11A/C/D, S4-12 đến S4-17. PA4 hạn 29/11, task nào còn mở sau hạn thì chuyển sang tuần 1 của Sprint 5.
- **Ngôn ngữ:** website và AI assistant mặc định tiếng Việt, tiếng Anh là tùy chọn.

## 3. Phân công

Mã task xếp theo due date tăng dần. Mô tả chi tiết: [PA5_Task_Descriptions.md](PA5_Task_Descriptions.md).

| ID | Summary | Epic | Assignee | Priority | Start | Due | Giờ |
| --- | --- | --- | --- | --- | :---: | :---: | :---: |
| S5-01 | AI Assistant Backend: Endpoints & Member Data | EP-06 | Dat Pham | Highest | 30/11 | 02/12 | 7 |
| S5-02 | Fix Defects: Accounts, Staff & Check-in | EP-01 | Hiền Trần Lê Thu | High | 30/11 | 01/12 | 2 |
| S5-03 | Fix Defects: PT Booking, Group Sessions & Training Plan | EP-02 | Trinh Nguyễn Thị Ngọc | High | 30/11 | 01/12 | 2 |
| S5-04 | Fix Defects: Packages, POS & Revenue | EP-04 | Dat Pham | High | 30/11 | 01/12 | 4 |
| S5-05 | Fix Defects: Branches, Loyalty, Group Classes & Body Measurement | EP-03 | Gia Hưng | High | 30/11 | 01/12 | 4 |
| S5-06 | Set Up the Katalon Studio Project | EP-07 | Gia Hưng | High | 30/11 | 03/12 | 3 |
| S5-07 | Build the AI Evaluation Dataset | EP-06 | Hiền Trần Lê Thu | High | 30/11 | 04/12 | 6 |
| S5-08 | AI Assistant: LLM Integration, Guardrails & Fallback | EP-06 | Dat Pham | Highest | 02/12 | 04/12 | 7 |
| S5-09 | Review the UI & Update the Frontend | EP-07 | Trinh Nguyễn Thị Ngọc | High | 02/12 | 04/12 | 6 |
| S5-10 | Connect the Chat UI to the Real AI API | EP-06 | Dat Pham | High | 04/12 | 05/12 | 4 |
| S5-11 | Prepare Vietnamese Demo Seed Data | EP-07 | Gia Hưng | High | 03/12 | 06/12 | 5 |
| S5-12 | Prepare the Week 9 Weekly Report | EP-08 | Hiền Trần Lê Thu | Medium | 05/12 | 06/12 | 2 |
| S5-13 | Review the Demo Screens in Vietnamese & English | EP-07 | Gia Hưng | High | 03/12 | 06/12 | 4 |
| S5-14 | Prepare the Demo Environment & Publish Release v0.5-pa5 | EP-02 | Trinh Nguyễn Thị Ngọc | Highest | 03/12 | 08/12 | 6 |
| S5-15 | Run the AI Model Experiments | EP-06 | Dat Pham | High | 05/12 | 08/12 | 6 |
| S5-16 | Write the ML Model Evaluation Document | EP-06 | Dat Pham | High | 07/12 | 09/12 | 5 |
| S5-17 | Automate Katalon Test Cases: Accounts, Staff & Check-in (14 use cases) | EP-07 | Hiền Trần Lê Thu | High | 03/12 | 10/12 | 14 |
| S5-18 | Automate Katalon Test Cases: PT Booking, Group Sessions & Training Plan (13 use cases) | EP-07 | Trinh Nguyễn Thị Ngọc | High | 03/12 | 10/12 | 13 |
| S5-19 | Automate Katalon Test Cases: Branches, Loyalty, Group Classes & Body Measurement (14 use cases) | EP-07 | Gia Hưng | High | 03/12 | 10/12 | 14 |
| S5-20 | Automate Katalon Test Cases: Packages, POS, Revenue & AI Assistant (13 use cases) | EP-07 | Dat Pham | High | 04/12 | 10/12 | 13 |
| S5-21 | Prepare the Slide Template & Merge the Slides | EP-08 | Trinh Nguyễn Thị Ngọc | High | 04/12 | 10/12 | 4 |
| S5-22 | Presentation Part: Problem Statement, Product Position, Users/Market, Use-Case Model & NFR | EP-08 | Hiền Trần Lê Thu | High | 07/12 | 10/12 | 4 |
| S5-23 | Presentation Part: Team Structure, Architecture & Technologies | EP-08 | Trinh Nguyễn Thị Ngọc | High | 07/12 | 10/12 | 4 |
| S5-24 | Presentation Part: Testing, Katalon, Checkout & Check-in Demo | EP-08 | Gia Hưng | High | 06/12 | 10/12 | 4 |
| S5-25 | Presentation Part: AI Model Choice, Evaluation, AI Demo & Conclusion | EP-08 | Dat Pham | High | 07/12 | 10/12 | 4 |
| S5-26 | Write the Demo Script & Record a Backup Video | EP-08 | Hiền Trần Lê Thu | High | 08/12 | 10/12 | 4 |
| S5-27 | Update the Vision, Use-Case Specification & Database Design | EP-08 | Hiền Trần Lê Thu | Medium | 07/12 | 11/12 | 4 |
| S5-28 | Update the SDP, SAD & API Contract | EP-08 | Trinh Nguyễn Thị Ngọc | Medium | 10/12 | 11/12 | 5 |
| S5-29 | Prepare the Automated Test Report | EP-07 | Gia Hưng | High | 09/12 | 11/12 | 5 |
| S5-30 | Prepare the Q&A Question Bank | EP-08 | Gia Hưng | Medium | 09/12 | 11/12 | 4 |
| S5-31 | Update the Test Plan, Test Cases & Test Report | EP-07 | Gia Hưng | Medium | 09/12 | 11/12 | 4 |
| S5-32 | Rehearse the Presentation | EP-08 | Trinh Nguyễn Thị Ngọc | High | 11/12 | 12/12 | 12 |
| S5-33 | Prepare the Week 10 Weekly Report | EP-08 | Hiền Trần Lê Thu | Medium | 12/12 | 13/12 | 2 |
| S5-34 | Package & Submit PA5 | EP-08 | Trinh Nguyễn Thị Ngọc | Highest | 12/12 | 13/12 | 3 |

Cần lưu ý:

- **Thứ tự làm:** các luồng demo trước (UC 2.2, 2.11, 2.31, 2.20), sau đó đến phần còn lại. Nếu không kịp thì vẫn đủ yêu cầu tối thiểu.
- **UC khó tự động hóa qua UI:** 2.3 (email khôi phục mật khẩu), 2.21 (auto check-out theo giờ), 2.41 (đóng năm loyalty), 2.48 (email báo slot trống). Cần cách kích hoạt job và kiểm tra kết quả qua API hoặc DB.
- **UC 2.38, 2.39** chỉ viết được sau khi xong S5-01, S5-10. Câu trả lời của LLM thay đổi, nên chỉ assert mode, từ chối, nguồn, không assert nguyên văn.
- Script viết trước code freeze (07/12) có thể phải sửa lại khi UI đổi.

**Khối lượng cả sprint sau thay đổi (ước tính):** Hiền 42 giờ, Trinh 47 giờ, Hưng 47 giờ, Đạt 54 giờ. Đạt quá tải, nên cân nhắc chuyển S5-20 hoặc một phần việc khác cho người còn lại.

**Chia phần nói (tổng 15 phút):**

| Người | Nội dung | Slide | Phút |
| --- | --- | :---: | :---: |
| Hiền | Problem statement, product position, users/market, use-case model, NFR | 6 | 4 |
| Trinh | Cấu trúc nhóm và trách nhiệm, kiến trúc và công nghệ, mở demo PT booking | 5 | 4 |
| Hưng | Testing (gồm Katalon), demo checkout và check-in | 4 | 3.5 |
| Đạt | Lựa chọn AI model, thí nghiệm đánh giá, demo AI assistant, kết luận | 5 | 3.5 |

**Kịch bản demo đề xuất:** Receptionist bán gói PT tại quầy → Member đăng nhập, đặt lịch PT → Member hỏi AI số buổi PT còn lại → Admin xem dashboard doanh thu.

## 4. Mốc chính

| Ngày | Mốc |
| --- | --- |
| 04/12 | AI chạy được trên backend; bộ câu hỏi đánh giá sẵn sàng (project Katalon xong từ 03/12) |
| 07/12 | Code freeze (chỉ sửa lỗi chặn demo); có khung slide |
| 09/12 | Xong Model Evaluation |
| 10/12 | Xong script Katalon, slide và kịch bản demo |
| 11/12 | Xong Automated Test Report |
| 12/12 | Tổng duyệt |
| 13/12 | Nộp final package |

Phụ thuộc chính: `S5-01 → S5-08 → S5-10 → S5-15 → S5-16 → S5-25`. S5-01 trễ thì cả phần AI trễ theo.

## 5. Cần kiểm tra lại khi có đề chính thức

- [ ] Ngày thuyết trình và hạn nộp (đề cũ: thuyết trình trước hạn nộp 2 ngày). Nếu khác 13/12 thì dời toàn bộ mốc.
- [ ] Thang điểm và tiêu chí chấm.
- [ ] Công cụ automated test (Katalon có còn bắt buộc không), số use case và scenario tối thiểu.
- [ ] Thời lượng, số slide, yêu cầu thời gian nói mỗi người.
- [ ] Ngôn ngữ thuyết trình và demo (đang giả định thuyết trình tiếng Anh).
- [ ] Có yêu cầu và template riêng cho model evaluation không.
- [ ] Tên file nộp và Group ID (đề cũ ghi `PA6-Group[GroupId]-final-report.zip` dù là PA5).
- [ ] Hạng mục mới chưa có trong đề cũ (deployment, video demo, CI/CD, user manual...).
