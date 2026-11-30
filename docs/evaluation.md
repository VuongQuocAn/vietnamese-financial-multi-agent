# Đánh giá trên ViFinBench

Phần này đồng bộ số liệu và cách diễn giải với **Chương 4 của báo cáo DACNTT** do Project Owner cung cấp, gồm Bảng 4.2–4.7. Các số trong bảng là phần trăm trừ khi có đơn vị khác. Đây là cập nhật tài liệu, không chạy lại benchmark hoặc ghi đè các hồ sơ chấm lịch sử. Xem ghi chú phiên bản ở cuối trang khi tái lập kết quả.

## Dữ liệu và thiết kế thực nghiệm

ViFinBench gồm **600 câu, 200 SH + 200 MH + 200 NR**, lấy từ tài liệu công bố của 15 doanh nghiệp trong các niên độ 2021–2025. Nguồn có 1.488 trang JSON; tập trích xuất gồm 41 tài liệu, trong đó 37 báo cáo đầy đủ, ba báo cáo một phần và một công văn. Gold và rubric dùng để hậu kiểm, không đưa vào request runtime.

Trước khi khóa cấu hình đã dành riêng **90 câu (30 mỗi nhóm)**. Sau khi khóa, chạy 90 câu này và 510 câu còn lại với cùng cấu hình. Báo cáo ghi **428/510 ID** từng xuất hiện trong danh sách phát triển, nên không coi 510 câu là tập kiểm tra hoàn toàn độc lập. Kết quả 600 mô tả toàn ViFinBench; 90 câu dành riêng là mốc riêng về khái quát. Theo quy tắc chấm cuối: 90 câu có **43/90 đúng nội dung, 36/90 đúng có căn cứ**; 510 câu có **256/510 và 225/510** tương ứng.

Hệ đa tác nhân dùng `gpt-4o-mini`, snapshot quan sát `gpt-4o-mini-2024-07-18`, ngữ cảnh ban đầu 36.000 ký tự và tối đa một lượt xử lý lại. Coordinator tự route, các agent không nhận nhãn nhóm benchmark hoặc Gold. Bản benchmark là A + SH-only, tag `eo-frozen-benchmark-600-v1`, commit `5e93724ece11a487b9f7f9c5518cb1a08c92784c`; [freeze record](../configs/eo-frozen-release.json) giữ hash. Bản portable bổ sung cài đặt/launcher/cache, không tạo một lượt benchmark 600 mới.

Đối chứng RAG lấy trang làm đơn vị truy xuất: Dense dùng BGE-M3; Hybrid kết hợp dense/BM25 bằng RRF (hằng số 60); Hybrid + Reranker xếp hạng lại 20 trang bằng BGE-reranker-v2-m3, chuyển tối đa năm trang cho model sinh. Qwen3-8B AWQ tắt thinking, giới hạn context truy xuất 9.000 token. GPT-4o-mini dùng cùng thứ tự trang nhưng đọc văn bản dựng lại; không bảo đảm phần văn bản cuối giống hệt Qwen vì giới hạn 9.000 token chỉ áp dụng cho Qwen. Đây là cấu hình baseline trong báo cáo, khác bộ E5/chunk của [pipeline EO](data.md).

## Tiêu chí chấm

Chấm **Final thực sự đến người dùng** theo [rubric SH/NR/MH](Huong_dan_cham_diem_SH_NR_MH.md). Candidate đúng nhưng không được phát hành không được tính đúng. Final rỗng/từ chối nhận điểm nội dung 0. Nhóm lấy theo manifest benchmark, kể cả route khác.

- **SH · Typed Acc.**: đối chiếu theo kiểu đáp án; số được chuẩn hóa, khoảng cần đúng hai đầu mút theo thứ tự, ngày/tên/văn bản có quy tắc tương ứng.
- **MH · Full Acc.**: đủ các ý bắt buộc; khẳng định sai làm đổi kết luận mất điểm toàn phần. Bộ chấm EO xét điều kiện này; bộ chấm chính RAG kiểm từng ý bắt buộc, chưa kiểm độc lập mọi ý bổ sung có mâu thuẫn hay không.
- **Claim-P/R/F1**: P là phần nhận định được Gold xác nhận trong số nhận định đã nêu; R là phần ý bắt buộc trả lời đúng. Tính F1 từng câu rồi trung bình, không lấy hai trung bình P/R để tính lại F1. EO dùng đối chiếu từng claim đã lưu; RAG dùng gpt-6-luna và trung bình trên lượt chấm hợp lệ của từng chỉ số. Vì khác triển khai chấm, so sánh MH chỉ mô tả điểm quan sát, không xác lập ưu thế suy luận nhiều bước.
- **NR · Num. EM**: trị số exact sau chuẩn hóa. **Value + Unit** yêu cầu đúng cả số và đơn vị. **Acc. ±1 ULP** là chỉ số phụ, cho phép sai một đơn vị ở chữ số làm tròn cuối; không thay Num. EM.
- **Ctx. Support**: tỷ lệ claim được context đã cấp hỗ trợ, tính từng câu rồi trung bình theo quy tắc lượt chấm hợp lệ. Theo báo cáo, cả RAG và EO được hậu kiểm ngữ nghĩa bằng **gpt-6-luna**, cùng định nghĩa/cách tổng hợp.
- **Grounded Acc.**: Final đúng và nguồn gắn với từng claim chứng minh đúng claim đó; NR còn phải đúng đơn vị và có proof đúng đại lượng/kỳ/toán hạng/nguồn. Không dùng Ctx. Support thay Grounded Acc., không so Grounded EO trực tiếp với Ctx. Support RAG. Calculator chạy đúng biểu thức chưa chứng minh đúng nghiệp vụ.

## Kết quả chính trên 600 câu — Bảng 4.2

| Mô hình nền | Phương pháp | SH · Typed Acc. | MH · Full Acc. | NR · Num. EM | Overall Acc. |
| --- | --- | --- | --- | --- | --- |
| Qwen3-8B | Dense RAG | 65,5 | 10,5 | 21,0 | 32,33 |
| Qwen3-8B | Hybrid RAG | 73,0 | 15,0 | 23,5 | 37,17 |
| Qwen3-8B | Hybrid + Reranker | 74,0 | 18,0 | 27,0 | 39,67 |
| GPT-4o-mini | Dense RAG | 71,0 | 14,0 | 21,5 | 35,50 |
| GPT-4o-mini | Hybrid RAG | 72,5 | 20,0 | 25,0 | 39,17 |
| GPT-4o-mini | Hybrid + Reranker | 80,5 | 21,5 | 25,0 | 42,33 |
| GPT-4o-mini | EO Multi-Agent (đề xuất) | 78,5 | 23,0 | 48,0 | 49,83 |

Overall gộp số câu đúng của ba nhóm, mỗi nhóm có 200 câu. EO đạt **157 + 46 + 96 = 299/600 (49,83%)**. So với Hybrid + Reranker dùng cùng GPT-4o-mini: SH thấp hơn 2,0 điểm phần trăm, MH cao hơn 1,5 điểm theo cách chấm mỗi hệ, NR cao hơn 23,0 điểm. Không quy toàn bộ chênh lệch hai hệ thống cho riêng EO.

## Bằng chứng và số học — Bảng 4.3

| Mô hình nền | Phương pháp | SH · Ctx. Support | NR · Num. EM | NR · Value + Unit | NR · Acc. ±1 ULP |
| --- | --- | --- | --- | --- | --- |
| Qwen3-8B | Dense RAG | 69,5 | 21,0 | 20,0 | 22,5 |
| Qwen3-8B | Hybrid RAG | 76,0 | 23,5 | 21,5 | 28,0 |
| Qwen3-8B | Hybrid + Reranker | 77,0 | 27,0 | 24,5 | 31,5 |
| GPT-4o-mini | Dense RAG | 74,0 | 21,5 | 21,5 | 24,0 |
| GPT-4o-mini | Hybrid RAG | 84,5 | 25,0 | 25,0 | 28,5 |
| GPT-4o-mini | Hybrid + Reranker | 86,0 | 25,0 | 25,0 | 32,0 |
| GPT-4o-mini | EO Multi-Agent (đề xuất) | 80,5 | 48,0 | 47,0 | 48,5 |

NR của EO đạt **96/200 đúng trị số (48,0%)**, **94/200 đúng cả số và đơn vị (47,0%)**, **97/200 trong dung sai (48,5%)**. Không gọi cả 96 câu là đúng đủ. SH Ctx. Support của EO là **80,5%**, khác SH Typed Acc. 78,5% và Grounded Acc. 77,0%.

## Chất lượng MH — Bảng 4.4

| Mô hình nền | Phương pháp | Full Acc. | Claim-P | Claim-R | Claim-F1 | Ctx. Support |
| --- | --- | --- | --- | --- | --- | --- |
| Qwen3-8B | Dense RAG | 10,5 | 19,7 | 21,6 | 15,9 | 40,9 |
| Qwen3-8B | Hybrid RAG | 15,0 | 26,9 | 29,1 | 22,0 | 51,9 |
| Qwen3-8B | Hybrid + Reranker | 18,0 | 28,2 | 32,9 | 25,1 | 57,9 |
| GPT-4o-mini | Dense RAG | 14,0 | 23,5 | 27,7 | 20,5 | 49,9 |
| GPT-4o-mini | Hybrid RAG | 20,0 | 31,2 | 36,9 | 28,6 | 60,3 |
| GPT-4o-mini | Hybrid + Reranker | 21,5 | 33,9 | 40,3 | 32,3 | 64,0 |
| GPT-4o-mini | EO Multi-Agent (đề xuất) | 23,0 | 53,2 | 42,3 | 43,6 | 66,3 |

EO có Claim-F1 **43,6%** theo giá trị làm tròn của báo cáo, tính macro từng câu. MH Ctx. Support **66,3%** so với 64,0% của GPT Hybrid + Reranker theo quy trình hậu kiểm mô tả trong báo cáo. Chỉ số này không có nghĩa 66,3% Final đúng đủ hoặc có đủ citation; MH Full là **23,0%**, Grounded là **12,5%**.

Để phân biệt phạm vi nguồn: Grounded Acc. của Full trên **toàn bộ 600** là SH **77,0% (154/200)**, MH **12,5% (25/200)**, NR **41,0% (82/200)**; tổng **261/600 (43,5%)**. Không nhầm bảng này với Grounded trên tập con 150 cặp bên dưới.

## Ảnh hưởng của EO — Bảng 4.5

So sánh cùng **150 ID, 50 mỗi nhóm**. w/o EO (B2) bỏ đặc tả EO tường minh, dùng câu hỏi gốc cho truy xuất đầu, vẫn giữ routing, Calculator và Verifier. Thí nghiệm bao gồm ảnh hưởng tiếp theo lên tuyến xử lý/truy vấn, không tách tác động nhân quả của từng prompt hoặc công cụ.

| Chỉ số | Cấu hình | ViFinBench-SH | ViFinBench-MH | ViFinBench-NR | Overall |
| --- | --- | --- | --- | --- | --- |
| Answer Acc. ↑ | Full | 78,0 | 28,0 | 60,0 | 55,3 |
|  | w/o EO | 80,0 | 20,0 | 38,0 | 46,0 |
|  | Δ Full − w/o EO | −2,0 | +8,0 | +22,0 | +9,3 |
| Grounded Acc. ↑ | Full | 76,0 | 26,0 | 48,0 | 50,0 |
|  | w/o EO | 78,0 | 20,0 | 30,0 | 42,7 |
|  | Δ Full − w/o EO | −2,0 | +6,0 | +18,0 | +7,3 |

Theo số đếm trong báo cáo: Answer **83/150 → 69/150** khi bỏ EO; Full hơn **14 câu, 9,3 điểm phần trăm**. NR đóng góp +11 câu (30 so với 19), MH +4 (14 so với 10), SH −1 (39 so với 40). Grounded là **75/150 so với 64/150**, hơn 11 câu, 7,3 điểm; theo nhóm Full **38/13/24**, B2 **39/10/15**. Đây là kết quả tập con 150 cặp, không thay các điểm trên 600 câu.

## Ảnh hưởng của lượt xử lý lại — Bảng 4.6

w/o Recovery là **tái tạo offline** đáp án có thể phát hành ngay sau lần xác minh đầu trong cùng 600 trace, không phải một batch live mới.

| Chỉ số | Cấu hình | ViFinBench-SH | ViFinBench-MH | ViFinBench-NR | Overall |
| --- | --- | --- | --- | --- | --- |
| Answer Acc. ↑ | Full | 78,5 | 23,0 | 48,0 | 49,83 |
|  | w/o Recovery | 77,5 | 23,0 | 44,5 | 48,33 |
|  | Δ Full − w/o Recovery | +1,0 | 0,0 | +3,5 | +1,50 |
| Grounded Acc. ↑ | Full | 77,0 | 12,5 | 41,0 | 43,5 |
|  | w/o Recovery | 76,0 | 12,5 | 40,5 | 43,0 |
|  | Δ Full − w/o Recovery | +1,0 | 0,0 | +0,5 | +0,5 |

Recovery thêm **9/600 câu đúng nội dung** (2 SH, 7 NR) và **3/600 đúng có căn cứ**. Ở ba ca grounded, nội dung đúng đã có từ lượt đầu; lượt xử lý lại giúp nó đến người dùng cùng căn cứ, nên tách khỏi cải thiện suy luận. MH không tăng Full/Grounded trong cấu hình này.

## Tài nguyên hệ đa tác nhân — Bảng 4.7

| Nhóm | Lượt gọi | Lượt có số liệu token | Token đầu vào | Token đầu ra | Chi phí ghi nhận (USD) | Thời gian trung vị (giây/câu) |
| --- | --- | --- | --- | --- | --- | --- |
| SH | 653 | 653 | 2.288.627 | 74.163 | 0,36075825 | 17,43 |
| MH | 858 | 858 | 5.667.402 | 149.128 | 0,90159030 | 32,46 |
| NR | 698 | 695 | 4.993.435 | 102.038 | 0,72799485 | 26,16 |
| Toàn bộ | 2.209 | 2.206 | 12.949.464 | 325.329 | 1,99034340 | 24,14 |

Bảng chỉ tính các lần thực thi tạo **600 đầu ra chính thức**: 2.209 request, **2.206 có usage**, thiếu ba request NR. Chi phí ghi nhận **1,99034340 USD** chỉ gồm phần có số liệu. Trong input có **1.963.648 cached token**; cached đã nằm trong input, không cộng thêm vào tổng token. Tổng token biết được là **13.274.793** (12.949.464 input + 325.329 output).

Tính thêm một request của attempt dở VFB-SH-0021 thì toàn đợt là **2.210 request / 1,99064235 USD**; không trộn phạm vi này vào bảng 600 đầu ra. Recovery được kích hoạt trên **132 QA**, phát sinh 249 request, 248 có usage và **0,26687325 USD**, đã nằm trong bảng, không cộng lần hai. Trung vị E2E chung **24,14 giây/QA**; không thay bằng thời gian API hoặc thời gian cài/tải cache. Không so chi phí/latency với RAG vì báo cáo không có phép đo tương đương cùng 600 câu.

## Nguồn số liệu và tái lập

Nguồn trình bày của trang này là **Chương 4, Bảng 4.2–4.7 trong báo cáo DACNTT**. Tài liệu không chấm lại, đổi Final hoặc cập nhật điểm trong CSV lịch sử. Trên máy phát triển, artifact Ctx. Support Codex cũ có MH 55,98% và hồ sơ B2-COMPLETE cũ có các tổng khác Bảng 4.5; không dùng chúng để tuyên bố đã tái lập các kết quả cập nhật **66,3% / 75–64 Grounded / 83–69 Answer** của báo cáo. Muốn kiểm toán lại các cập nhật đó cần bộ điểm/nhật ký hậu kiểm tương ứng phiên bản báo cáo.

Git giữ [scorer](../scripts/benchmark_scoring/score.py) và các helper trong `scripts/benchmark_scoring/`. Việc tái tạo cần Gold, judgments và trace đúng phiên bản; không tự chạy scorer lên batch bất kỳ rồi coi là hậu kiểm ngữ nghĩa hoàn tất. Các bộ bàn giao sau không nằm trong clone public:

- `artifacts/evidence/EO-FROZEN-BENCHMARK-600-SCORING/`: Final khóa, bảng điểm 600, claim mapping/proof, rubric/hash và usage.
- `artifacts/evidence/EO-ABLATION-150-B2-COMPLETE/`: hồ sơ B2 150 cặp lịch sử; đối chiếu phiên bản điểm trước khi dùng với báo cáo.
- `artifacts/evidence/EO-ABLATION-150/`: tái tạo w/o Recovery và hồ sơ B1, không dùng B1 thay B2.
- `artifacts/evidence/EO-FROZEN-CTX-SUPPORT-SH-MH/`: lượt chấm Codex offline lịch sử, không gán nhầm thành nhật ký gpt-6-luna của báo cáo.
- `artifacts/evidence/EO-PORTABLE-CLI-PUBLISH-01/`: smoke public và checksum Release, không cộng vào benchmark.

Giới hạn kết luận: PDF chỉ đối chiếu theo mẫu trang, không audit từng QA của toàn bộ bộ dữ liệu; 510 câu không độc lập hoàn toàn với phát triển; MH có khác biệt bộ chấm giữa EO/RAG. Hiệu quả riêng của EF-EG, kiểm tra tuân thủ và sinh báo cáo phân tích chưa được định lượng bằng thí nghiệm này.
