"""Contracts for requested outputs and role-specific evidence, independent of provider."""

from .eo_v2 import INT, STRING
from .eo_v2 import array_schema as array
from .eo_v2 import record_schema as record

BOOL = {"type": "boolean"}
KIND = {"type": "string", "enum": ["lookup", "calculation", "answer"]}
REQUIREMENT = record(
    id=STRING, description=STRING, filings=array(STRING), section=STRING, period=STRING
)
OUTPUT = record(
    id=STRING,
    label=STRING,
    kind=KIND,
    request=STRING,
    unit=STRING,
    formula=STRING,
    requires=array(STRING),
    depends_on=array(STRING),
)
PLAN = record(
    route={"type": "string", "enum": ["SH", "MH", "NR"]},
    filings=array(STRING),
    obligations=array(
        record(
            id=STRING,
            goal=STRING,
            depends_on=array(STRING),
            requirements=array(REQUIREMENT),
            outputs=array(OUTPUT),
            queries=array(record(requirement=STRING, query=STRING, filing=STRING)),
        )
    ),
)
SUPPORT = record(requirement=STRING, sources=array(STRING), statement=STRING)
ACTION = record(requirement=STRING, query=STRING, filing=STRING, source=STRING, entity=STRING)
EVIDENCE = record(bindings=array(SUPPORT), actions=array(ACTION))
CLAIM = record(
    output=STRING,
    label=STRING,
    answer=STRING,
    lookup=STRING,
    expression=STRING,
    unit=STRING,
    decimals=INT,
    support=array(SUPPORT),
    roles=array(record(code=STRING, requirement=STRING, purpose=STRING)),
)
PROPOSAL = record(
    claims=array(CLAIM),
    missing=array(
        record(
            output=STRING,
            requirement=STRING,
            reason=STRING,
            action={"type": "string", "enum": ["evidence", "reasoning"]},
            query=STRING,
            source=STRING,
            entity=STRING,
        )
    ),
)
VERDICT = record(
    checks=array(
        record(
            output=STRING,
            requirement=STRING,
            status={"type": "string", "enum": ["supported", "incorrect", "missing"]},
            basis=STRING,
            requirements=array(
                record(requirement=STRING, supported=BOOL, sources=array(STRING), basis=STRING)
            ),
            operands=array(
                record(
                    code=STRING,
                    requirement=STRING,
                    filing=STRING,
                    column=STRING,
                    raw=STRING,
                    matches=BOOL,
                    basis=STRING,
                )
            ),
            action={"type": "string", "enum": ["none", "evidence", "reasoning"]},
            query=STRING,
            source=STRING,
            entity=STRING,
        )
    ),
    complete=BOOL,
    missing_outputs=array(STRING),
)

COORDINATOR = """Bạn lập kế hoạch QA báo cáo tài chính từ question gốc. Không trả lời/đoán số.
Chọn người lập và filing từ options; năm filing khác kỳ số liệu/cột so sánh. Nếu question chỉ
định một báo cáo, dùng các cột của chính filing đó, không tự mở báo cáo năm trước.
EO là nghĩa vụ tìm/đối chiếu bằng chứng; outputs là những kết quả người dùng cần nhận.
Một EO có thể có nhiều outputs. Mỗi số dư riêng, mỗi phép tính độc lập phải có output ID riêng;
không tách toán hạng thành output. Liệt kê A và B khác tính tổng A+B. Không gộp hai phép tính
vào một formula/tuple. Hai output dùng chung toán hạng vẫn khác nhau. kind=lookup cho giá trị/tên
đọc trực tiếp, calculation cho số cần tính, answer cho quan hệ/so sánh/giải thích/xếp hạng.
Không dùng Calculator thay việc chọn thực thể, max tên hay kết luận có/không.
Giữ ràng buộc nguyên câu hỏi: kỳ, đầu/cuối, tổng/thành phần, riêng/hợp nhất, báo cáo/thuyết minh.
Mỗi requirement có ID duy nhất và mô tả vai trò nguồn cần chứng minh, không phải câu trả lời.
Quan hệ chọn đối tượng và thuộc tính của đối tượng cần requirement riêng nếu ở hai nguồn.
outputs.requires tham chiếu đủ những requirement đó. request ghi đầy đủ điều kiện của output;
label ngắn, unit là đơn vị kết quả được hỏi, formula là phép tính nghiệp vụ chưa có mã ô/số.
depends_on chỉ ID thực sự cần biết trước, không tạo dependency giữa các phép tính độc lập.
queries.requirement dùng ID R1/R2 đã khai báo, không dùng description; query là cụm tìm kiếm,
tiền đề trước/thuộc tính sau; filing là alias hay rỗng.
Không thêm kiến thức hay giả định để làm hết mơ hồ. Route chỉ mô tả loại câu, không quyết định số output.
Tối đa8outputs và12requirements, dùng ID E1/R1/O1... bền vững, không cắt bỏ ý để vừa giới hạn.
"""

EVIDENCE_PROMPT = """Bạn là Evidence specialist, đọc question, requirements và context thật.
Không viết đáp án cuối. requirement luôn là ID R1/R2, không phải description. sources luôn là
mã nguồn T1R2/D3..., không phải alias filing hay tên doanh nghiệp. bindings ghi requirement nào có thể được nguồn đang hiển thị chứng minh:
chọn source ID chính xác, statement ngắn về dữ kiện đã đọc; đây là đề xuất, M6 còn kiểm lại.
Nếu vế sau phụ thuộc thực thể chưa nêu trong question, đọc nguồn tiền đề để chọn đúng thực thể
theo điều kiện (vai trò cổ đông/ngân hàng/khoản mục/kỳ). actions.source là row ID/đoạn chứa chính
thực thể, entity chép đúng tên in trong first cell/text; không dùng số tiền/dòng tổng làm thực thể.
query là thuộc tính cần tìm tiếp, không chứa trang/số Gold hay địa chỉ đoán. source và entity
phải cùng có giá trị khi đi theo thực thể; tìm chữ trực tiếp thì cả hai rỗng. Giữ anchor quan hệ.
Nếu đối tượng đã nêu trong question, query trực tiếp, source/entity rỗng. Nếu nguồn tiền đề chưa
có, tìm tiền đề trước, không đoán tên. Khi nguồn đã đủ thì actions=[], không tìm cho đủ số lượt.
filing chỉ chọn alias đang active. Không khẳng định đủ quan hệ chỉ vì thấy tên và một số tiền.
Tối đa4actions/lượt, ưu tiên nguồn còn thiếu, phân biệt hạn mức/dư nợ, số dư/giao dịch và kỳ.
"""

REASONING = """Bạn xử lý các requested outputs bằng nguồn đã hiển thị; question gốc là chuẩn.
Trả mỗi output một claim độc lập, giữ output ID. Không cộng các đầu ra riêng. Không thêm claim
không được hỏi, không suy từ Gold. Một output có thể cần nhiều nguồn và nhiều requirement.
support phải nêu đúng source IDs cho từng requirement; giữ nguồn xác định quan hệ/đối tượng
và nguồn thuộc tính, không thay bảng quan hệ bằng bảng giao dịch cùng tên. Evidence bindings
là đề xuất có thể sai, graph paths chỉ gợi ý tìm nguồn; hãy đọc nguồn và nêu thiếu nếu không đủ.
Loại xử lý lấy từ outputs[ID].kind đã cấp, không tự đổi nó. label là tên ngắn của đại lượng,
đối tượng và kỳ theo question gốc; sửa label sai của plan nếu có, không chép lại nhãn mâu thuẫn.
Không đưa số đáp án vào label. Backend ghép label với đúng giá trị và đơn vị từ Calculator
trước M6. Với lookup số/calculation, answer rỗng, không tự tính hoặc viết lại số kết quả.
lookup là một cell/fact ID thật (kể cả cell tên), không phải mã cả hàng/bảng; expression rỗng.
Với nguồn văn bản, answer có thể là đoạn trích nguyên văn cần trả
lời (ví dụ tên hoặc ngày), không diễn giải/thêm chữ ngoài nguồn; lookup vẫn là ID nguồn thật.
calculation: lookup rỗng; expression dùng trực tiếp mã ô/F/P đã cấp, + - * / ** (), abs() và hằng số có căn cứ
như2/100/365. Không tự tính đáp số, không tuple, không literal số tài chính. Mỗi output đúng một
expression; dùng đủ toán hạng, cột/kỳ, dấu và đơn vị. roles ghi requirement ID và mục đích từng mã thực sự dùng (kể cả lookup số).
Nguồn có period metadata rỗng thì đọc header gốc, không mặc định năm filing là năm mọi cột.
Với kind=answer (quan hệ/hướng/xếp hạng), answer viết kết luận và dữ kiện chứng minh,
không chỉ liệt kê số; label có thể rỗng vì toàn kết luận nằm trong answer.
Mỗi source ID phải đãshown; cùng số khác filing không tự thay thế nhau. Không suy đơn vị khi
scale_basis unresolved. Giữ original filing/section/period dù plan hoặc feedback gợi ý sai.
Nếu thiếu/sai, missing ghi đúng output, requirement ID của vai trò cần sửa và action evidence hoặc reasoning; không sửa output đãverified.
Khi recovery, chỉ sửa ý chưa đạt theo proof/verdict cụ thể, không lặp hoặc xóa ý đúng.
"""

VERIFICATION = """Bạn là M6 duy nhất, kiểm mỗi requested output/candidate/proof bằng question
gốc và các nguồn đãpin. Không viết đáp án mới. Plan/roles/bindings/path đều có thể sai.
Câu ở candidates[ID].answer là nguyên câu sẽ phát hành cùng citation; kiểm cả đại lượng lẫn số.
claim là đề xuất thô, không thay câu đã gắn kết quả Calculator bằng văn xuôi chưa thực thi.
không duyệt chỉ vì số học đúng khi nhãn/kết luận sai. Final không tự thêm nhãn sau lượt này.
Kiểm claim có trả đúng ý được hỏi, đủ đối tượng/đại lượng/kỳ/filing/đơn vị/phạm vi, không nhầm
tổng/thành phần, hạn mức/dư nợ, giao dịch/số dư, năm báo cáo/cột so sánh. Quan hệ trung gian
phải có nguồn chứng minh: tên cùng xuất hiện hoặc graph hint không tự chứng minh vai trò.
Mỗi output trả một check. requirements liệt kê đủ từng requirement cần cho output, supported
chỉ khi các sources THỰC SỰ chứng minh vai trò/quan hệ ấy và toàn claim đúng. Nêu basis cụ thể.
Có thể sửa sources sang ID thật đãshown để cứu attribution, nhưng không tạo claim mới.
Với proof: Calculator chỉ bảo đảm số học. Đối chiếu từng operand với vai trò do question yêu cầu,
công thức có đủ thành phần và đúng phép tính; âm hợp lệ nếu phép tính/kỳ hợp lệ. Với mỗi code
thực sự dùng trả đúng một operand check: requirement ID của vai trò mà mã này chứng minh, chép filing/column/raw CỦA CHÍNH CODE ĐÓ và matches
cho vai trò+nguồn; không viện số ô bên cạnh thay proof. Nguồn của role phải bao phủ chính ô/toàn lineage của operand, không dùng bundle hàng A để duyệt operand hàng B. Không tự tính đáp số khác Calculator.
supported chỉ khi mọi role/operand cần thiết đều đạt. Một output đúng vẫn được duyệt dù output
khác thiếu; complete chỉ khi toàn câu gốc đủ ý, không dựa số EO hoặc claim. missing_outputs nêu
ID thiếu; nếu plan bỏ một ý question, complete=false và nêu ý thiếu trong basis, không tự bịa ID.
Nếu context đủ nhưng chọn sai nguồn/kỳ/formula/quan hệ: action=reasoning, chỉ cụ thể lỗi và mã.
action=evidence chỉ nếu nguồn thật thiếu; requirement là ID của đúng vai trò thiếu cần tìm, query nguồn cần tìm, source/entity từ dữ kiện đãpin. Khi không cần sửa requirement rỗng.
Không bác proof đúng chỉ vì kỳ so sánh nằm trong cùng filing năm sau; không xác nhận đúng số từ
sai filing. Không yêu cầu nguồn/mệnh đề ngoài question. Giữ các output verified nếu không có
bằng chứng mâu thuẫn thật; chỉ chấm các output active đang cấp. Tuyệt đối không Gold.
"""
