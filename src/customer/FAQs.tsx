import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";

const faqItems = [
  {
    id: 1,
    question: "Cửa hàng có giao hàng tận nơi không?",
    answer:
      "MilktyWay giao hàng trong bán kính 5km từ chi nhánh phục vụ. Đơn hàng từ 150.000đ được miễn phí giao hàng.",
  },
  {
    id: 2,
    question: "Làm thế nào để đăng ký làm hội viên?",
    answer:
      "Bạn có thể mở mục Tài khoản và xác thực số điện thoại bằng OTP demo. Hồ sơ hiện chỉ được lưu trên trình duyệt.",
  },
  {
    id: 3,
    question: "Điểm thành viên được dùng để làm gì?",
    answer:
      "Điểm dùng để xét hạng hội viên. Bản này không hỗ trợ đổi điểm thành tiền, voucher hoặc chương trình khuyến mãi.",
  },
  {
    id: 4,
    question: "Tôi có thể hủy đơn hàng sau khi đặt không?",
    answer:
      "Bạn có thể gửi yêu cầu hủy khi đơn đang chờ xác nhận hoặc đã xác nhận nhưng chưa được chuyển sang pha chế. Không giới hạn 5 phút. Cửa hàng cần xử lý yêu cầu trước khi đơn chuyển sang Đã hủy.",
  },
  {
    id: 5,
    question: "MilktyWay hỗ trợ phương thức thanh toán nào?",
    answer:
      "MilktyWay hỗ trợ thanh toán khi nhận hàng (COD), Ví MoMo và chuyển khoản ngân hàng. Trong bản demo hiện tại, hai phương thức online chỉ mô phỏng giao dịch, chưa kết nối hệ thống thanh toán thật.",
  },
  {
    id: 6,
    question: "Làm sao để xem trạng thái đơn hàng?",
    answer:
      "Mở Tài khoản → Đơn hàng & tích điểm, hoặc sử dụng Tra cứu với OTP demo nếu chưa đăng nhập.",
  },
];

export default function FAQsPage({inAccount=false,live=false}:{inAccount?:boolean;live?:boolean}={}) {
  const [openId, setOpenId] = useState<number | null>(null);

  return (
    <section className="feature-page faq-page">
      <div className="page-kicker">
        <span className="eyebrow">HELP CENTER</span>
        <h1>Câu hỏi thường gặp</h1>
        <p>
          Những thông tin hữu ích giúp bạn đặt hàng, thanh toán và sử dụng quyền
          lợi hội viên tại MilktyWay.
        </p>
      </div>

      <div className="faq-list">
        {faqItems.map((item) => {
          const isOpen = openId === item.id;

          return (
            <article
              className={`faq-item${isOpen ? " is-open" : ""}`}
              key={item.id}
            >
              <button
                type="button"
                className="faq-question"
                aria-expanded={isOpen}
                aria-controls={`faq-answer-${item.id}`}
                onClick={() => setOpenId(isOpen ? null : item.id)}
              >
                <span>{item.question}</span>

                <ChevronDown size={19} className="faq-chevron" />
              </button>

              <div
                id={`faq-answer-${item.id}`}
                className={`faq-answer${isOpen ? " is-open" : ""}`}
                aria-hidden={!isOpen}
              >
                <div className="faq-answer-inner">
                  <p>{live?({1:"Phí giao hàng và tổng tiền được hệ thống tính khi bạn chọn chi nhánh và đặt món.",2:"Mở mục Tài khoản và xác thực số điện thoại bằng OTP. Sau khi xác thực, hoàn tất đăng ký hội viên.",3:"Điểm dùng để xét hạng hội viên, không đổi điểm thành tiền.",5:"Thanh toán khi nhận hàng (COD). Thanh toán trực tuyến mô phỏng chỉ dùng trong môi trường kiểm thử.",6:"Mở Tài khoản → Đơn hàng hoặc sử dụng Tra cứu bằng số điện thoại, không cần tài khoản."} as Record<number,string>)[item.id]??item.answer:item.answer}</p>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {inAccount&&live&&<div className="faq-support-actions"><Link className="btn btn-soft" to="/account/complaints">Gửi và theo dõi khiếu nại</Link></div>}
      {!inAccount && <div className="feature-card faq-support">
        <h2>Bạn vẫn cần hỗ trợ?</h2>

        <p>
          Bạn có thể tra cứu đơn hàng hoặc gửi yêu cầu hỗ trợ cho MilktyWay.
        </p>

        <div className="faq-support-actions">
          <Link to={inAccount ? "/account/orders" : "/tra-cuu"} className="btn btn-primary">
            {inAccount ? "Đơn hàng của tôi" : "Tra cứu thông tin"}
          </Link>

          <Link to={inAccount ? "/account/complaints" : "/complaints"} className="btn btn-soft">
            Gửi khiếu nại
          </Link>
        </div>
      </div>}
    </section>
  );
}
