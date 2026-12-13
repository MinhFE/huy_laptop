from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs" / "handoff" / "m1-rc2" / "Huong-dan-demo-Huy-Laptop.docx"
NAVY = "18324B"
BLUE = "176B87"
PALE = "EAF2F6"
LIGHT = "F4F7F9"
TEXT = "263746"
MUTED = "586B7A"


def font(run, name="Arial", size=10.5, color=TEXT, bold=False):
    run.font.name = name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = RGBColor.from_string(color)
    rpr = run._element.get_or_add_rPr()
    fonts = rpr.rFonts
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.insert(0, fonts)
    fonts.set(qn("w:ascii"), name)
    fonts.set(qn("w:hAnsi"), name)
    fonts.set(qn("w:eastAsia"), name)
    return run


def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def cell_text(cell, value, *, color=TEXT, bold=False, size=9.2):
    cell.text = ""
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.space_before = Pt(1)
    p.paragraph_format.line_spacing = 1.08
    font(p.add_run(value), size=size, color=color, bold=bold)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def paragraph(doc, text="", *, style=None, color=TEXT, size=10.5, bold=False,
              before=0, after=5, italic=False):
    p = doc.add_paragraph(style=style)
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.line_spacing = 1.12
    if text:
        r = p.add_run(text)
        font(r, size=size, color=color, bold=bold)
        r.italic = italic
    return p


def bullet(doc, text, *, level=0, after=3):
    p = doc.add_paragraph(style="List Bullet" if level == 0 else "List Bullet 2")
    p.paragraph_format.left_indent = Inches(0.22 + 0.18 * level)
    p.paragraph_format.first_line_indent = Inches(-0.14)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.line_spacing = 1.08
    font(p.add_run(text), size=10, color=TEXT)
    return p


def numbered(doc, title, body):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.26)
    p.paragraph_format.first_line_indent = Inches(-0.23)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.08
    font(p.add_run(title + " "), size=10.1, color=BLUE, bold=True)
    font(p.add_run(body), size=10.1, color=TEXT)
    return p


def heading(doc, text, level=1):
    p = doc.add_paragraph(style=f"Heading {level}")
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_before = Pt(8 if level == 1 else 5)
    p.paragraph_format.space_after = Pt(4)
    font(p.add_run(text), size=15 if level == 1 else 11.5,
         color=NAVY if level == 1 else BLUE, bold=True)
    return p


def step(doc, time, title, actions, narration):
    t = doc.add_table(rows=1, cols=3)
    t.autofit = False
    widths = [Inches(0.82), Inches(1.42), Inches(4.55)]
    for i, width in enumerate(widths):
        t.columns[i].width = width
        t.rows[0].cells[i].width = width
    for cell in t.rows[0].cells:
        shade(cell, LIGHT)
    cell_text(t.cell(0, 0), time, color=BLUE, bold=True, size=9.2)
    cell_text(t.cell(0, 1), title, color=NAVY, bold=True, size=9.2)
    cell_text(t.cell(0, 2), actions + "\n" + narration, size=9.1)
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.line_spacing = 1
    font(p.add_run(" "), size=2, color=TEXT)


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    paragraph.paragraph_format.space_before = Pt(4)
    paragraph.paragraph_format.space_after = Pt(0)
    font(paragraph.add_run("HUY LAPTOP  |  DEMO M1-RC2-HF1  |  "), size=8, color=MUTED)
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    paragraph._p.append(field)


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def main():
    doc = Document()
    section = doc.sections[0]
    section.page_width = Inches(8.27)
    section.page_height = Inches(11.69)
    section.top_margin = Inches(0.62)
    section.bottom_margin = Inches(0.62)
    section.left_margin = Inches(0.72)
    section.right_margin = Inches(0.72)
    section.header_distance = Inches(0.25)
    section.footer_distance = Inches(0.28)

    normal = doc.styles["Normal"]
    normal.font.name = "Arial"
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = RGBColor.from_string(TEXT)
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Arial")
    for name in ("Heading 1", "Heading 2", "List Bullet", "List Bullet 2"):
        style = doc.styles[name]
        style.font.name = "Arial"
        style._element.rPr.rFonts.set(qn("w:eastAsia"), "Arial")

    title_style = doc.styles["Title"]
    title_style.font.name = "Arial"
    title_style.font.size = Pt(25)
    title_style.font.bold = True
    title_style.font.color.rgb = RGBColor.from_string(NAVY)
    title_style.font.underline = False
    title_style._element.rPr.rFonts.set(qn("w:eastAsia"), "Arial")
    title_ppr = title_style._element.get_or_add_pPr()
    for border in title_ppr.findall(qn("w:pBdr")):
        title_ppr.remove(border)

    add_page_number(section.footer.paragraphs[0])
    doc.core_properties.title = "Hướng dẫn demo sản phẩm Huy Laptop"
    doc.core_properties.subject = "Kịch bản trình diễn website M1-RC2-HF1"
    doc.core_properties.author = "Huy Laptop"
    doc.core_properties.keywords = "demo, Huy Laptop, M1-RC2-HF1"

    p = doc.add_paragraph(style="Title")
    p.paragraph_format.space_after = Pt(4)
    title_run = font(p.add_run("Hướng dẫn demo sản phẩm Huy Laptop"), size=25, color=NAVY, bold=True)
    title_run.underline = False
    title_ppr = p._p.get_or_add_pPr()
    for border in title_ppr.findall(qn("w:pBdr")):
        title_ppr.remove(border)
    paragraph(doc, "Kịch bản giới thiệu cho khách hàng  |  M1-RC2-HF1  |  15 phút",
              color=BLUE, size=10.5, bold=True, after=11)
    paragraph(
        doc,
        "Tài liệu này giúp người trình bày dẫn khách hàng qua hành trình chính của Huy Laptop: "
        "tìm laptop, nhận tư vấn theo nhu cầu, so sánh lựa chọn, đặt đơn mô phỏng và xem công cụ quản trị. "
        "Buổi demo dùng bộ dữ liệu R3 dành cho trình diễn. Giá và tồn kho là dữ liệu minh họa; "
        "thanh toán không kết nối cổng thu tiền thật.",
        size=10.6, after=8
    )

    info = doc.add_table(rows=1, cols=2)
    info.autofit = False
    info.columns[0].width = Inches(3.25)
    info.columns[1].width = Inches(3.54)
    cell_text(info.cell(0, 0), "MỤC TIÊU\nCho khách thấy một luồng liền mạch từ nhu cầu đến danh sách laptop và đơn hàng.", color=NAVY, bold=True, size=9.4)
    cell_text(info.cell(0, 1), "BẢN DEMO\nM1-RC2-HF1 chạy local; giao diện tiếng Việt; dữ liệu sản phẩm có hồ sơ nguồn.", color=NAVY, bold=True, size=9.4)
    shade(info.cell(0, 0), PALE)
    shade(info.cell(0, 1), PALE)

    heading(doc, "Chuẩn bị trước buổi demo")
    numbered(doc, "1.", "Hoàn tất cài đặt bản M1-RC2-HF1, nạp dữ liệu R3 và tạo sẵn một tài khoản khách cùng một tài khoản quản trị.")
    numbered(doc, "2.", "Khởi động API và website bằng các helper trong thư mục docs/handoff/m1-rc2; để hai cửa sổ máy chủ mở trong buổi demo.")
    numbered(doc, "3.", "Kiểm tra website tại http://127.0.0.1:5190 và API tại http://127.0.0.1:3400/api/health. Kiểm tra dịch vụ tư vấn AI bằng một phiên riêng trước khi đón khách.")
    numbered(doc, "4.", "Mở cửa sổ ẩn danh để không lẫn phiên cá nhân. Dùng màn hình máy tính để bàn hoặc laptop; bảng so sánh dễ đọc nhất trên màn hình rộng.")
    numbered(doc, "5.", "Chuẩn bị tên, số điện thoại và địa chỉ giả lập cho bước đặt hàng. Không nhập thông tin nhận hàng thật của khách; không để lộ mật khẩu hoặc khóa dịch vụ.")

    heading(doc, "Điểm vào của các màn hình", level=2)
    links = doc.add_table(rows=1, cols=2)
    links.autofit = False
    links.columns[0].width = Inches(1.55)
    links.columns[1].width = Inches(5.24)
    for cell in links.rows[0].cells:
        shade(cell, NAVY)
    cell_text(links.cell(0, 0), "Màn hình", color="FFFFFF", bold=True, size=9)
    cell_text(links.cell(0, 1), "Địa chỉ local", color="FFFFFF", bold=True, size=9)
    set_repeat_table_header(links.rows[0])
    for label, url in [
        ("Cửa hàng", "http://127.0.0.1:5190/"),
        ("Tư vấn chọn máy", "http://127.0.0.1:5190/tu-van"),
        ("Quản trị sản phẩm", "http://127.0.0.1:5190/quan-tri/san-pham"),
        ("API health", "http://127.0.0.1:3400/api/health"),
    ]:
        cells = links.add_row().cells
        cell_text(cells[0], label, bold=True, size=9)
        cell_text(cells[1], url, color=BLUE, size=9)

    doc.add_page_break()
    heading(doc, "Kịch bản trình diễn 15 phút")
    paragraph(doc, "Đi theo một câu chuyện duy nhất: khách có nhu cầu rõ, hệ thống làm rõ và xác nhận trước khi gợi ý, sau đó khách chọn và tạo đơn demo.", size=10.2, after=7)
    step(doc, "0-2 phút", "Danh mục", "Mở cửa hàng, tìm một cấu hình đang bán; thử lọc theo hãng, giá hoặc RAM.", "Lời dẫn: “Danh mục dùng dữ liệu sản phẩm có nguồn. Khách có thể lọc nhanh theo tiêu chí quen thuộc.”")
    step(doc, "2-6 phút", "Tư vấn AI", "Mở Tư vấn chọn máy và nhập: “Tôi cần laptop khoảng 20 triệu để học lập trình.” Đọc lại phần tóm tắt rồi bấm “Đúng nhu cầu, gợi ý máy”.", "Lời dẫn: “Hệ thống xác nhận lại nhu cầu trước khi xếp hạng. Danh sách do backend tính; AI giúp hiểu câu tự nhiên và diễn đạt kết quả.”")
    step(doc, "6-8 phút", "Chi tiết và so sánh", "Mở một gợi ý, xem cấu hình, giá và tồn; chọn thêm một máy để so sánh.", "Lời dẫn: “Thông số thiếu được ghi nhận là chưa có dữ liệu. Không cần khách đọc điểm benchmark để hiểu khác biệt cơ bản.”")
    step(doc, "8-12 phút", "Giỏ hàng và đơn demo", "Đăng nhập tài khoản khách đã chuẩn bị, thêm một máy vào giỏ, kiểm tra tổng tiền rồi điền thông tin giả lập và đặt hàng.", "Lời dẫn: “Giỏ và đơn gắn với tài khoản. Giá và tồn được kiểm tra lại lúc đặt; thanh toán trong bản demo không trừ tiền.”")
    step(doc, "12-14 phút", "Quản trị", "Đăng nhập tài khoản admin trong cửa sổ riêng. Mở danh sách sản phẩm, xem hồ sơ nguồn và lịch sử; mở danh sách đơn demo.", "Lời dẫn: “Admin quản lý sản phẩm, nguồn kiểm tra và đơn hàng. Thay đổi kỹ thuật cần được xác nhận lại; lịch sử vẫn được lưu.”")
    step(doc, "14-15 phút", "Tổng kết", "Quay về trang cửa hàng và mời khách đặt câu hỏi.", "Lời dẫn: “Hành trình M1 nối tư vấn, danh mục và mua hàng trong một hệ thống. Giá, tồn và thanh toán vẫn ở chế độ minh họa.”")

    heading(doc, "Kịch bản hội thoại mẫu")
    numbered(doc, "Khách:", "“Tôi cần laptop khoảng 20 triệu để học lập trình.”")
    numbered(doc, "Người demo:", "“Trước khi tìm, hệ thống tóm tắt ngân sách và mục đích để khách xác nhận.”")
    numbered(doc, "Thao tác:", "Chỉ bấm xác nhận sau khi tóm tắt đúng. Đọc tên máy và giá đang hiển thị; không đọc điểm xếp hạng kỹ thuật.")
    numbered(doc, "Câu hỏi tiếp:", "“Máy thứ hai trong danh sách khác máy đầu ở điểm nào?” Chỉ sử dụng khi danh sách đã được tạo thành công.")
    numbered(doc, "Nếu đổi nhu cầu:", "Nhắn “Tăng thêm 5 triệu”, xem tóm tắt mới và yêu cầu khách xác nhận lại trước khi cập nhật gợi ý.")

    doc.add_page_break()
    heading(doc, "Phần quản trị và kết thúc")
    heading(doc, "Trình bày quản trị an toàn", level=2)
    bullet(doc, "Dùng tài khoản admin đã chuẩn bị. Cho khách xem danh sách sản phẩm, trạng thái hồ sơ nguồn và lịch sử xác nhận.")
    bullet(doc, "Có thể mở form sản phẩm để giới thiệu cách nhập điểm CPU/GPU, nguồn review hoặc tài liệu nhà cung cấp và checkbox xác nhận.")
    bullet(doc, "Trong buổi demo, không lưu sửa đổi vào 30 hồ sơ R3 đã nghiệm thu. Nếu cần trình diễn thao tác lưu, hãy chuẩn bị riêng một sản phẩm thử.")
    bullet(doc, "Nếu đã tạo đơn demo, mở danh sách đơn và hủy khi đơn còn ở trạng thái cho phép. Kiểm tra kho được hoàn lại một lần.")
    heading(doc, "Điều cần nói rõ")
    bullet(doc, "Giá và số lượng tồn trong dữ liệu demo không phải báo giá hoặc tồn kho trực tiếp của cửa hàng.")
    bullet(doc, "Trang thanh toán tạo đơn mô phỏng; hiện không có cổng thanh toán và không thu tiền.")
    bullet(doc, "Model AI viết hội thoại; backend kiểm tra nhu cầu, dữ kiện sản phẩm và thứ tự gợi ý. Chỉ xếp hạng sau khi khách xác nhận tóm tắt hiện tại.")
    bullet(doc, "Kết quả AI có thể diễn đạt khác nhau. Nếu thiếu nguồn hoặc benchmark hợp lệ, hệ thống có thể báo chưa đủ dữ liệu thay vì tự điền.")
    bullet(doc, "Bản M1 chạy local để demo. Bảng so sánh trên màn hình điện thoại cuộn ngang; hãy dùng màn hình rộng để trình bày phần này.")

    heading(doc, "Nếu tư vấn AI gián đoạn")
    paragraph(doc, "Không trình bày câu trả lời giả như kết quả thật. Bấm Thử lại khi dịch vụ hồi phục; nếu vẫn gián đoạn, tiếp tục giới thiệu danh mục, chi tiết, so sánh và đơn demo. Nhu cầu và kết quả đã lưu được thiết kế để giữ lại khi lỗi provider.", size=10.1, after=7)
    heading(doc, "Checklist sau buổi demo", level=2)
    bullet(doc, "Hủy đơn thử còn ở trạng thái cho phép và xác nhận kho đã trở về số lượng ban đầu.")
    bullet(doc, "Đăng xuất tài khoản demo; đóng hai cửa sổ máy chủ bằng Ctrl+C khi không sử dụng.")
    bullet(doc, "Không để lại mật khẩu, khóa API hoặc dữ liệu nhận hàng thật trong ảnh chụp hay biên bản demo.")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print("Demo guide created")


if __name__ == "__main__":
    main()
