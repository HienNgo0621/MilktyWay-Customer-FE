import { useEffect, useState } from "react";
import type { FormEvent } from "react";

export function useDemoOtpRemaining(deadline: number) {
  const [,setSeconds] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const update = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0;
}
export function demoOtpClock(seconds: number) {
  return String(Math.floor(seconds / 60)).padStart(2,"0") + ":" + String(seconds % 60).padStart(2,"0");
}
export function DemoOtpTimers({remaining, resendWait}: {remaining:number; resendWait:number}) {
  return <div className="otp-timers" aria-label="Thời gian xác thực OTP demo">
    <div className="otp-timer-row"><span>{remaining ? "Mã OTP còn hiệu lực" : "Mã OTP đã hết hạn"}</span><strong className={remaining===0?"otp-timer-expired":""}>{demoOtpClock(remaining)}</strong></div>
    <div className="otp-timer-row"><span>{resendWait ? "Tạo mã mới sau" : "Có thể tạo mã mới"}</span><strong>{demoOtpClock(resendWait)}</strong></div>
  </div>;
}

type Props = {
  onVerified: () => void;
  onBack: () => void;
};

export default function MockOtpStep({ onVerified, onBack }: Props) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [expiry,setExpiry]=useState(()=>Date.now()+300000);
  const [resendAt,setResendAt]=useState(()=>Date.now()+60000);
  const remaining=useDemoOtpRemaining(expiry);
  const resendWait=useDemoOtpRemaining(resendAt);
  function issueDemoOtp(){
    if(Date.now()<resendAt)return;
    const now=Date.now();setExpiry(now+300000);setResendAt(now+60000);setOtp("");setError("");
  }

  const handleVerify = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(Date.now()>=expiry){setError("Mã OTP đã hết hạn. Vui lòng tạo mã mới.");return;}

    if (!/^[0-9]{6}$/.test(otp)) {
      setError("Mã OTP phải gồm đúng 6 chữ số.");
      return;
    }

    if (otp !== "123456") {
      setError("Mã OTP không chính xác. Vui lòng thử lại.");
      return;
    }

    setError("");
    onVerified();
  };

  return (
    <form
      className="feature-card otp-verification-card"
      onSubmit={handleVerify}
    >
      <span className="eyebrow">PHONE VERIFICATION</span>

      <h2>Xác thực số điện thoại</h2>

      <p>Vui lòng nhập mã OTP để tiếp tục xem thông tin.</p>

      <div className="otp-demo-code">
        Mã OTP test của bạn là:
        <strong>123456</strong>
      </div>

      <label>
        Mã OTP gồm 6 chữ số
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={otp}
          onChange={(event) => {
            setOtp(event.target.value.replace(/\D/g, ""));
            setError("");
          }}
          placeholder="Nhập 123456"
          required
        />
      </label>

      <DemoOtpTimers remaining={remaining} resendWait={resendWait}/>
      {error && <p className="payment-failed-description">{error}</p>}

      <div className="lookup-otp-actions">
        <button type="submit" className="btn btn-primary lookup-otp-submit" disabled={remaining===0}>
          {remaining?"Xác thực OTP":"Mã OTP hết hạn"}
        </button>
        <div className="lookup-otp-secondary">
        <button type="button" className="otp-text-action lookup-otp-back" onClick={onBack}>
          Đổi số điện thoại
        </button>
        <button type="button" className="otp-text-action lookup-otp-resend" disabled={resendWait>0} onClick={issueDemoOtp}>
          {resendWait?"Tạo mã mới ("+demoOtpClock(resendWait)+")":"Tạo mã mới"}
        </button>
        </div>
      </div>
    </form>
  );
}
