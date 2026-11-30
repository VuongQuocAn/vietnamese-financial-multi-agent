# Đánh giá nghiên cứu

Dùng [rubric SH/NR/MH](Huong_dan_cham_diem_SH_NR_MH.md) đã khóa. Chấm **Final đã phát hành**, không thay bằng candidate. Lưu manifest/hash output trước khi mở Gold; dùng trace để hậu kiểm nguồn, proof và recovery. BLOCKED/Final rỗng vẫn nằm trong mẫu số. Nhóm lấy theo manifest benchmark, kể cả runtime route khác.

## Chỉ số

| Nhóm | Điểm nội dung | Kiểm tra riêng |
|---|---|---|
| SH | Đúng theo loại đáp án và chuẩn hóa của rubric | Đúng nguồn, Grounded FULL, candidate đúng bị mất |
| MH | Full đủ mọi ý; tách strict Full không có khẳng định sai thực chất | Claim Precision/Recall/F1, số ý Gold đúng và đúng có nguồn, quan hệ giữa đối tượng |
| NR | Trị số exact theo benchmark | Đơn vị, cả trị số và đơn vị, dung sai làm tròn ở cột riêng, proof đúng nghiệp vụ tới Final |

Citation chỉ có giá trị nếu chứng minh chính claim đang chấm. Một số trùng nguồn nhưng sai dòng/kỳ/đối tượng không đạt nguồn. Calculator tạo proof hoặc tính đúng biểu thức chưa đủ: phải kiểm đại lượng, kỳ, dấu, công thức, đơn vị và nguồn toán hạng. MH Claim-F1 macro là trung bình theo QA; tỷ lệ ý Gold đúng có nguồn có mẫu số là tổng ý Gold, không trộn hai cách tổng hợp.

Ctx. Support đo tỷ lệ claim thực tế trong Final được context đã cấp hỗ trợ, rồi trung bình theo câu; độc lập với độ bao phủ Gold và yêu cầu citation. Bổ sung trên 200 SH/200 MH: **80,50% / 55,98%**, không có NA, Final rỗng tính 0. Đây là Codex hậu kiểm offline; baseline dùng Luna nên khác người chấm dù cùng định nghĩa/cách tổng hợp. Không thay các điểm benchmark gốc.

## Benchmark chính đã khóa

Runtime **A + SH-only**, `gpt-4o-mini`, snapshot ghi nhận `gpt-4o-mini-2024-07-18`. Tag benchmark `eo-frozen-benchmark-600-v1` tại commit `5e93724ece11a487b9f7f9c5518cb1a08c92784c`; [freeze record](../configs/eo-frozen-release.json) lưu hash. Bộ 600 gồm 90 pilot được khóa làm thành phần chính thức và 510 câu chạy tiếp, tổng 200 mỗi nhóm. Không lấy thêm một bản pilot/ablation khác cho cùng ID.

| Nhóm | Nội dung đúng | Grounded FULL |
|---|---:|---:|
| SH | 157/200 (78,50%) | 154/200 (77,00%) |
| MH | 46/200 (23,00%) | 25/200 (12,50%) |
| NR | 96/200 (48,00%) | 82/200 (41,00%) |
| Tổng | 299/600 (49,83%) | 261/600 (43,50%) |

NR 96 là trị số exact; đúng cả trị số và đơn vị là **94/200**, không gọi cả 96 là đúng đủ. MH có 41/200 strict Full; Full và Grounded FULL không đồng nghĩa. Các điểm nguồn dựa trên JSON/trace, không phải audit độc lập toàn bộ PDF.

Bản portable `b6433c3` chỉ bổ sung cài đặt, cấp tài nguyên, cấu hình model và sửa launcher/cache; đường mặc định đã đối chứng replay. Smoke public đúng một câu và unit test không phải benchmark 600 mới hoặc căn cứ vượt baseline RAG.

## Ablation

Đối chứng **Full so với Full − EO (B2)**: 150 ID cùng cặp, 50 mỗi nhóm, dùng Final đã khóa. Điểm B2 chính thức ở hồ sơ COMPLETE, không thay bằng B1 gặp lỗi giao diện trước đó.

| Chỉ số | Full | Full − EO (B2) |
|---|---:|---:|
| Answer, SH/MH/NR | 39/50 · 14/50 · 30/50 | 40/50 · 14/50 · 19/50 |
| Answer, tổng | 83/150 | 73/150 |
| Grounded, tổng | 69/150 | 63/150 |

B2 còn một ca mất claim đã duyệt sau recovery (MH-0073), chấm theo Final thực tế, không bù điểm. Thay đổi route, truy vấn và prompt nối là một phần khác biệt giữa hai bản; không quy toàn bộ chênh lệch cho riêng EO hoặc một prompt.

**Full − Recovery** là replay offline trên 600 checkpoint/trace của Full, không phải chạy một batch live mới: thêm recovery giúp 9/600 câu về nội dung và 3/600 Grounded FULL; ba ca grounded là cứu bàn giao kỹ thuật. Không ghi mọi lần gọi lại agent là “phối hợp cứu thành công”.

## Hồ sơ và tái tạo điểm

Git chứa [scorer](../scripts/benchmark_scoring/score.py) cùng các helper trong `scripts/benchmark_scoring/`; scorer cần judgments/Gold/trace local đã review, không tự tạo đánh giá ngữ nghĩa đáng tin cho batch bất kỳ. Không gọi API judge để diễn giải các số đã khóa.

Bộ bàn giao Project Owner/Tech Lead (các đường sau **không thuộc clone Git public**):

- `artifacts/evidence/EO-FROZEN-BENCHMARK-600-SCORING/`: report, metrics, qa-scores.csv, official-output-map, claim mapping MH, proof checks, rubric/hash và usage.
- `artifacts/evidence/EO-ABLATION-150-B2-COMPLETE/`: report, pairs.csv 150 cặp, runtime/manifest hash, lỗi giữ claim và usage.
- `artifacts/evidence/EO-ABLATION-150/`: phần Full − Recovery, recovery-evaluation.csv/recovery-metrics.json; B1 chỉ là hồ sơ lịch sử.
- `artifacts/evidence/EO-FROZEN-CTX-SUPPORT-SH-MH/`: điểm từng câu và claim-review.jsonl.
- `artifacts/evidence/EO-PORTABLE-CLI-PUBLISH-01/`: trace một câu smoke public và checksum Release, không cộng vào benchmark.

Token input đã bao gồm cached input. Giữ request/retry có usage, tránh đếm lặp log/result hoặc cộng usage replay như chi phí live mới. Tách thời gian cài/tải tài nguyên, E2E QA và thời gian API; không dùng một smoke hoặc số liệu song song khác cấu hình để kết luận đóng góp thuật toán.
