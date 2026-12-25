import {useDemoOtpRemaining,DemoOtpTimers,demoOtpClock} from "../MockOtpStep";
import {
  useState,
  useRef,
  useId,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  Link,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  UserRound,
  ReceiptText,
  MapPin,
  Heart,
  LogOut,
  ChevronRight,
  HelpCircle,
  MessageSquareWarning,
  Pencil,
  Save,
  X,
  Plus,
  Trash2,
  Check,
} from "lucide-react";
import { useAccount } from "./AccountContext";
import {
  getMemberTierFromPoints,
  getMemberTierProgress,
  memberTierLabels,
  money,
  products,
  type MemberProfile,
  type Product,
  type Order,
} from "../data";
import { normalizePhone } from "../services/policy";
import type { Address } from "./accountStore";
import {
  createDemoMember,
  validateRegistration,
  newLocalId,
} from "./registration";
// UI v2: styles are loaded after storefront CSS in main.tsx.

// UI v2: one navigation item for profile + membership, support stays inside account.
const menu = [
  { to: "/account", title: "Thông tin cá nhân", icon: UserRound },
  { to: "/account/orders", title: "Đơn hàng & tích điểm", icon: ReceiptText },
  { to: "/account/addresses", title: "Sổ địa chỉ", icon: MapPin },
  { to: "/account/favorites", title: "Món yêu thích", icon: Heart },
  { to: "/account/support", title: "Hỗ trợ", icon: HelpCircle },
  {
    to: "/account/complaints",
    title: "Gửi khiếu nại",
    icon: MessageSquareWarning,
  },
];
function safeReturn(value: string | null) {
  return value &&
    (value === "/" ||
      /^\/(account(?:\/.*)?|menu|cart|checkout)$/.test(value)) &&
    !value.includes("//")
    ? value
    : "/account";
}
// UI v3: route đăng ký riêng; OTP của hội viên đã có không tạo hồ sơ trùng.
export function AccountLogin({
  members,
  registration = false,
}: {
  members: MemberProfile[];
  registration?: boolean;
}) {
  const account = useAccount(),
    navigate = useNavigate(),
    location = useLocation();
  const target = safeReturn(
    new URLSearchParams(location.search).get("returnTo"),
  );
  const [step, setStep] = useState<"phone" | "otp" | "profile">("phone");
  const [phone, setPhone] = useState(""),
    [verified, setVerified] = useState(""),
    [code, setCode] = useState(""),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [consent, setConsent] = useState(false),
    [error, setError] = useState(""),
    [registrationAddress, setRegistrationAddress] = useState("");
  const [expires, setExpires] = useState(0),
    [attempts, setAttempts] = useState(0);
  const [resendAt,setResendAt]=useState(0);
  const remaining=useDemoOtpRemaining(step==="otp"?expires:0);
  const resendWait=useDemoOtpRemaining(step==="otp"?resendAt:0);
  if (account.member) return <Navigate to={target} replace />;
  function issue() {
    if(step==="otp"&&Date.now()<resendAt)return;
    const p = normalizePhone(phone);
    if (!p) {
      setError("Nhập số điện thoại Việt Nam hợp lệ.");
      return;
    }
    setVerified(p);
    setCode("");
    setAttempts(0);
    setExpires(Date.now() + 5 * 60_000);
    setResendAt(Date.now()+60_000);
    setStep("otp");
    setError("");
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (step === "phone") {
        issue();
        return;
      }
      if (step === "otp") {
        if (Date.now() > expires || attempts >= 5) {
          setError(
            "Mã hết hiệu lực hoặc quá số lần thử. Quay lại để tạo mã mới.",
          );
          return;
        }
        if (code !== "123456") {
          setAttempts((a) => a + 1);
          setError("Mã OTP không đúng.");
          return;
        }
        if (members.some((m) => normalizePhone(m.phone) === verified)) {
          account.login(verified);
          navigate(target, { replace: true });
        } else setStep("profile");
        return;
      }
      // UI v3: only accept a verified phone; same canonical form as Management.
      const registrationData = validateRegistration({
        name,
        phone: verified,
        email,
        address: registrationAddress,
        consent,
      });
      if (Date.now() > expires) {
        setStep("phone");
        setError("Phiên xác thực hết hạn.");
        return;
      }
      if (members.some((m) => normalizePhone(m.phone) === verified)) {
        setStep("phone");
        setError("Hồ sơ đã tồn tại. Hãy xác thực lại.");
        return;
      }
      const newMember = createDemoMember(registrationData);
      account.saveProfile(newMember);
      // Nếu có địa chỉ đăng ký, đưa vào sổ địa chỉ mặc định; không ghi đè địa chỉ đã lưu.
      try {
        account.login(
          verified,
          registrationData.address
            ? {
                id: newLocalId(),
                label: "Nhà",
                name: registrationData.name,
                phone: verified,
                address: registrationData.address,
              }
            : undefined,
        );
      } catch {
        setStep("phone");
        setError(
          "Hồ sơ đã được tạo trên thiết bị này. Hãy đăng nhập lại; bạn có thể bổ sung địa chỉ trong tài khoản.",
        );
        return;
      }
      navigate(target, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu tài khoản.");
    }
  }
  return (
    <section className="mw-account auth-page">
      <div className="auth-flow">
      <Link className="auth-shop-link" to="/menu"><span aria-hidden="true">←</span> Tiếp tục mua hàng</Link>
      <form className="account-panel auth-panel" onSubmit={submit}>
        <div className="auth-avatar">
          <UserRound size={24} />
        </div>
        <h1>
          {step === "phone"
            ? registration
              ? "Đăng ký hội viên"
              : "Đăng nhập"
            : step === "otp"
              ? "Xác thực số điện thoại"
              : "Đăng ký hội viên"}
        </h1>
        {step === "phone" && (
          <p className="auth-description">
            {registration
              ? "Tạo hồ sơ hội viên bằng số điện thoại."
              : "Nhập số điện thoại để tiếp tục."}
          </p>
        )}
        {step === "phone" ? (
          <label>
            Số điện thoại
            <input
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              placeholder="09xxxxxxxx"
            />
          </label>
        ) : null}
        {step === "otp" ? (
          <>
            <p>
              Mã kiểm thử cho {verified}: <strong>123456</strong> (không gửi
              SMS).
            </p>
            <label>
              Mã OTP
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
              />
            </label>
          </>
        ) : null}
        {step === "profile" ? (
          <>
            <label>
              Số điện thoại đã xác thực
              <input readOnly value={verified} />
            </label>
            <label>
              Họ tên
              <input
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label>
              Email (không bắt buộc)
              <input
                type="email"
                autoComplete="email"
                maxLength={150}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Địa chỉ (không bắt buộc)
              <textarea
                autoComplete="street-address"
                rows={2}
                maxLength={300}
                value={registrationAddress}
                onChange={(e) => setRegistrationAddress(e.target.value)}
                placeholder="Số nhà, đường, phường/xã..."
              />
            </label>
            <label className="account-check">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                required
              />{" "}
              Tôi đồng ý lưu và xử lý thông tin đăng ký hội viên trên thiết bị
              này.
            </label>
          </>
        ) : null}
        {step==="otp"&&<DemoOtpTimers remaining={remaining} resendWait={resendWait}/>}
        {error && (
          <p role="alert" className="account-error">
            {error}
          </p>
        )}
        <button className="account-primary" disabled={step==="otp"&&remaining===0}>
          {step === "phone"
            ? "Tiếp tục"
            : step === "otp"
              ? (remaining?"Xác thực":"Mã OTP hết hạn")
              : "Đăng ký hội viên"}
        </button>
        {step !== "phone" && (
          <div className="auth-otp-actions">
            <button
              type="button"
              className="otp-text-action"
              onClick={() => {
                setStep("phone");
                setVerified("");
                setCode("");
                setConsent(false);
                setName("");
                setEmail("");
                setRegistrationAddress("");
                setError("");
              }}
            >
              Đổi số điện thoại
            </button>
            {step === "otp" && <button type="button" className="otp-text-action" disabled={resendWait>0} onClick={issue}>{resendWait?"Tạo mã mới ("+demoOtpClock(resendWait)+")":"Tạo mã mới"}</button>}
          </div>
        )}
        {step === "phone" && <p className="auth-switch">
          <span>{registration ? "Đã có tài khoản?" : "Chưa có tài khoản?"}</span>{" "}
          <Link to={(registration ? "/login" : "/register") + "?returnTo=" + encodeURIComponent(target)}>
            {registration ? "Đăng nhập" : "Đăng ký hội viên"}
          </Link>
        </p>}
      </form>
      </div>
    </section>
  );
}
export function AccountLayout({ children }: { children: ReactNode }) {
  const a = useAccount(),
    loc = useLocation(),
    nav = useNavigate();
  if (!a.member)
    return (
      <Navigate
        to={"/login?returnTo=" + encodeURIComponent(loc.pathname)}
        replace
      />
    );
  return (
    <section className="mw-account">
      <div className="account-heading">
        <h1>Tài khoản của tôi</h1>
        <p>Xin chào, {a.member.name}</p>
      </div>
      <div className="account-layout">
        <aside className="account-panel account-sidebar">
          <nav aria-label="Điều hướng tài khoản">
            {menu.map(({ to, title, icon: Icon }) => (
              <NavLink key={to} end={to === "/account"} to={to}>
                <Icon size={17} />
                <span className="account-nav-desktop">{title}</span><span className="account-nav-mobile">{({"/account":"Cá nhân","/account/profile":"Cá nhân","/account/orders":"Đơn hàng","/account/addresses":"Địa chỉ","/account/favorites":"Yêu thích","/account/support":"Hỗ trợ","/account/complaints":"Khiếu nại","/account/membership":"Hội viên"} as Record<string,string>)[to] ?? title}</span>
                <ChevronRight className="account-chevron" size={14} />
              </NavLink>
            ))}
          </nav>
          <button
            type="button"
            className="account-logout"
            onClick={() => {
              a.logout();
              nav("/login", { replace: true });
            }}
          >
            <LogOut size={17} /> Đăng xuất
          </button>
        </aside>
        <div className="account-content">{children}</div>
      </div>
    </section>
  );
}

// UI v2: the profile is read-only by default. Editing is explicit, phone is immutable.
export function AccountProfile() {
  const a = useAccount();
  const [editing, setEditing] = useState(false),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false);
  if (!a.member) return null;
  const member = a.member,
    progress = getMemberTierProgress(member.points);
  // UI v3: stop the click from submitting after React swaps edit/save controls.
  function startEdit(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    setName(member.name);
    setEmail(member.email);
    setMessage("");
    setFailed(false);
    setEditing(true);
  }
  function cancel() {
    setEditing(false);
    setMessage("");
    setFailed(false);
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    if (!name.trim()) {
      setFailed(true);
      setMessage("Họ tên không được để trống.");
      return;
    }
    try {
      a.saveProfile({ ...member, name: name.trim(), email: email.trim() });
      setEditing(false);
      setFailed(false);
      setMessage("Đã lưu thông tin.");
    } catch {
      setFailed(true);
      setMessage("Không thể lưu hồ sơ. Vui lòng thử lại.");
    }
  }
  return (
    <div className="account-profile-grid">
      <form className="account-panel account-form" onSubmit={save}>
        <div className="account-section-head">
          <h2>Thông tin cá nhân</h2>
          <div className="account-actions">
            {editing ? (
              <>
                <button
                  key="profile-save"
                  type="submit"
                  className="account-icon-button"
                  aria-label="Lưu thay đổi"
                  title="Lưu thay đổi"
                >
                  <Save size={18} />
                </button>
                <button
                  key="profile-cancel"
                  type="button"
                  className="account-icon-button"
                  aria-label="Hủy chỉnh sửa"
                  title="Hủy chỉnh sửa"
                  onClick={cancel}
                >
                  <X size={18} />
                </button>
              </>
            ) : (
              <button
                key="profile-edit"
                type="button"
                className="account-icon-button"
                aria-label="Chỉnh sửa thông tin"
                title="Chỉnh sửa thông tin"
                onClick={startEdit}
              >
                <Pencil size={17} />
              </button>
            )}
          </div>
        </div>
        {editing ? (
          <>
            <label>
              Họ tên
              <input
                autoFocus
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={80}
              />
            </label>
            <label>
              Số điện thoại
              <input readOnly value={a.phone} />
            </label>
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={150}
              />
            </label>
          </>
        ) : (
          <dl className="account-profile-details">
            <div>
              <dt>Họ tên</dt>
              <dd>{member.name}</dd>
            </div>
            <div>
              <dt>Số điện thoại</dt>
              <dd>{a.phone}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{member.email || "Chưa cập nhật"}</dd>
            </div>
          </dl>
        )}
        {message && (
          <p
            className={failed ? "account-error" : "account-success"}
            role={failed ? "alert" : "status"}
          >
            {message}
          </p>
        )}
      </form>
      <section className="account-reward" aria-label="Hạng thành viên">
        <div className="account-reward-top">
          <span>Thành viên MilktyWay</span>
          <span className="account-tier">
            {memberTierLabels[progress.currentTier]}
          </span>
        </div>
        <strong>
          {member.points.toLocaleString("vi-VN")} <small>điểm</small>
        </strong>
        <progress
          max={100}
          value={progress.progressPercent}
          aria-label="Tiến độ lên hạng"
        />
        <p>
          {progress.nextTier
            ? `Còn ${progress.pointsNeeded} điểm để lên ${memberTierLabels[progress.nextTier]}`
            : "Bạn đã đạt hạng cao nhất"}
        </p>
        <Link to="/account/orders">
          Xem lịch sử tích điểm <ChevronRight size={14} />
        </Link>
      </section>
    </div>
  );
}
// Compatibility export; there is no separate overview UI anymore.
export function AccountOverview() {
  return <AccountProfile />;
}

// UI v2: authenticated complaints reuse the existing order mutation, never ask OTP again.
export function AccountComplaint({
  orders,
  onCreateComplaint,
}: {
  orders: Order[];
  onCreateComplaint: (
    orderId: string,
    phone: string,
    category: string,
    description: string,
  ) => boolean;
}) {
  const a = useAccount();
  const [orderId, setOrderId] = useState(""),
    [category, setCategory] = useState("Giao thiếu sản phẩm"),
    [description, setDescription] = useState(""),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false);
  const owned = orders.filter(
    (o) =>
      !!a.member &&
      !!a.phone &&
      (normalizePhone(o.phone) === a.phone ||
        normalizePhone(o.memberPhone ?? "") === a.phone),
  );
  const selected = owned.find((o) => o.id === orderId);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFailed(true);
    if (!selected) {
      setMessage("Vui lòng chọn đơn hàng của bạn.");
      return;
    }
    if (description.trim().length < 10) {
      setMessage("Vui lòng mô tả vấn đề ít nhất 10 ký tự.");
      return;
    }
    if (
      !onCreateComplaint(
        selected.id,
        selected.phone,
        category,
        description.trim(),
      )
    ) {
      setMessage("Không thể gửi khiếu nại. Vui lòng thử lại.");
      return;
    }
    setFailed(false);
    setMessage("Đã ghi nhận khiếu nại trên thiết bị này.");
    setDescription("");
  }
  return (
    <form className="account-panel account-form" onSubmit={submit}>
      <h2>Gửi khiếu nại</h2>
      <p className="account-muted">
        Chọn đơn hàng và mô tả vấn đề bạn gặp phải.
      </p>
      {!owned.length ? (
        <p>
          Chưa có đơn hàng để gửi khiếu nại.{" "}
          <Link to="/menu">Xem Menu</Link>
        </p>
      ) : (
        <>
          <label>
            Đơn hàng
            <select
              required
              value={orderId}
              onChange={(e) => {
                setOrderId(e.target.value);
                setMessage("");
              }}
            >
              <option value="">Chọn đơn hàng</option>
              {owned.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} · {money(o.total)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Loại vấn đề
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {[
                "Giao thiếu sản phẩm",
                "Giao sai sản phẩm",
                "Sản phẩm bị hư hỏng",
                "Chất lượng đồ uống",
                "Vấn đề thanh toán",
                "Thái độ phục vụ",
                "Vấn đề khác",
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Nội dung
            <textarea
              required
              minLength={10}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả vấn đề (ít nhất 10 ký tự)"
            />
          </label>
          <button className="account-primary" type="submit">
            <MessageSquareWarning size={17} /> Gửi khiếu nại
          </button>
        </>
      )}
      {message && (
        <p
          role={failed ? "alert" : "status"}
          className={failed ? "account-error" : "account-success"}
        >
          {message}
        </p>
      )}
    </form>
  );
}
// UI v3: compact address book. Only open a form on explicit add/edit.
export function AccountAddresses() {
  const a = useAccount(), live = a.livePreferences;
  const [saving,setSaving]=useState(false);
  const busy=saving||!!live?.addressBusy;
  const [open, setOpen] = useState(false),
    [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState("Nhà"),
    [name, setName] = useState(a.displayName || a.member?.name || ""),
    [phone, setPhone] = useState(a.phone),
    [address, setAddress] = useState("");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  function start(row?: Address) {
    setEditing(row?.id ?? null);
    setLabel(row?.label ?? "Nhà");
    setName(row?.name ?? a.displayName ?? a.member?.name ?? "");
    setPhone(row?.phone ?? a.phone);
    setAddress(row?.address ?? "");
    setError("");
    setNotice("");
    setOpen(true);
  }
  function cancel() {
    setOpen(false);
    setEditing(null);
    setError("");
  }
  function change(items: Address[], id: string | null) {
    try {
      a.update({ ...a.preferences, addresses: items, defaultAddressId: id });
      setError("");
      return true;
    } catch {
      setError("Không thể lưu thay đổi.");
      return false;
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(busy)return;
    const p = normalizePhone(phone);
    if (!p || !name.trim() || !label.trim() || address.trim().length < 10) {
      setError("Vui lòng nhập đầy đủ thông tin hợp lệ.");
      return;
    }
    if (editing && !a.preferences.addresses.some((x) => x.id === editing)) {
      setError("Địa chỉ không còn tồn tại.");
      return;
    }
    const row: Address = {
      id: editing || newLocalId(),
      label: label.trim(),
      name: name.trim(),
      phone: p,
      address: address.trim(),
    };
    if(live){
      setSaving(true);setError("");setNotice("");
      try{
        if(editing)await live.editAddress(editing,row);
        else await live.addAddress(row,!a.preferences.addresses.length);
        cancel();setNotice("Đã lưu địa chỉ.");
      }catch(e){setError(e instanceof Error?e.message:"Không thể lưu thay đổi.");}
      finally{setSaving(false);}
      return;
    }
    const items = editing
      ? a.preferences.addresses.map((x) => (x.id === editing ? row : x))
      : [...a.preferences.addresses, row];
    if (
      change(
        items,
        items.some((x) => x.id === a.preferences.defaultAddressId)
          ? a.preferences.defaultAddressId
          : row.id,
      )
    ) {
      cancel();
      setNotice("Đã lưu địa chỉ.");
    }
  }
  return (
    <div className="account-addresses-v3">
      <section className="account-panel">
        <div className="account-section-head">
          <h2>Sổ địa chỉ</h2>
          <button
            type="button"
            className="account-primary address-add"
            disabled={busy||!!live&&(live.addressStatus!=="ready"||a.preferences.addresses.length>=10)}
            onClick={() => start()}
          >
            <Plus size={15} /> Thêm địa chỉ
          </button>
        </div>
        {live?.addressStatus==="loading"&&<p role="status">Đang tải sổ địa chỉ…</p>}
        {live?.addressStatus==="error"&&<p className="account-error" role="alert">{live.addressError} <button className="account-secondary" onClick={()=>void live.refreshAddresses()}>Tải lại</button></p>}
        {live&&a.preferences.addresses.length>=10&&<p className="account-muted">Đã đạt 10 địa chỉ.</p>}
        {(!live||live.addressStatus==="ready")&&!a.preferences.addresses.length && (
          <p className="address-empty account-muted">
            Chưa có địa chỉ giao hàng.
          </p>
        )}
        {a.preferences.addresses.map((x) => {
          const isDefault = x.id === a.preferences.defaultAddressId;
          return (
            <article className="account-address" key={x.id}>
              <div className="address-copy">
                <div className="address-title">
                  <b>{x.label}</b>
                  {isDefault && (
                    <span className="address-default">Mặc định</span>
                  )}
                </div>
                <p>
                  {x.name} · {x.phone}
                </p>
                <p className="account-muted">{x.address}</p>
              </div>
              <div className="address-actions">
                <div className="account-actions address-icon-actions">
                <button
                  type="button"
                  className="account-icon-button"
                  title="Sửa địa chỉ"
                  aria-label={"Sửa địa chỉ " + x.label}
                  disabled={busy||!!live&&live.addressStatus!=="ready"}
                  onClick={() => start(x)}
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  className="account-icon-button address-delete"
                  aria-label={"Xóa địa chỉ " + x.label}
                  title="Xóa địa chỉ"
                  disabled={busy||!!live&&live.addressStatus!=="ready"}
                  onClick={async () => {
                    if (!window.confirm("Xóa địa chỉ này?")) return;
                    if(live){setSaving(true);setError("");setNotice("");try{await live.deleteAddress(x.id);if(editing===x.id)cancel();setNotice("Đã xóa địa chỉ.");}catch(e){setError(e instanceof Error?e.message:"Không thể xóa.");}finally{setSaving(false);}return;}
                    const rest = a.preferences.addresses.filter(
                      (y) => y.id !== x.id,
                    );
                    if (
                      change(
                        rest,
                        isDefault
                          ? (rest[0]?.id ?? null)
                          : a.preferences.defaultAddressId,
                      )
                    ) {
                      if (editing === x.id) cancel();
                      setNotice("Đã xóa địa chỉ.");
                    }
                  }}
                >
                  <Trash2 size={16} />
                </button>
                </div>
                {!isDefault && (
                  <button
                    type="button"
                    className="address-default-action"
                    disabled={busy||!!live&&live.addressStatus!=="ready"}
                    onClick={async () => {
                      if(live){setSaving(true);setError("");setNotice("");try{await live.defaultAddress(x.id);setNotice("Đã đổi địa chỉ mặc định.");}catch(e){setError(e instanceof Error?e.message:"Không thể lưu.");}finally{setSaving(false);}return;}
                      if (change(a.preferences.addresses, x.id))
                        setNotice("Đã đổi địa chỉ mặc định.");
                    }}
                  >
                    Đặt mặc định
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {notice && (
          <p role="status" className="account-success">
            {notice}
          </p>
        )}
        {!open && error && (
          <p role="alert" className="account-error">
            {error}
          </p>
        )}
      </section>
      {open && (
        <form
          className="account-panel account-form address-form-v3"
          onSubmit={save}
        >
          <div className="account-section-head">
            <h2>{editing ? "Sửa địa chỉ" : "Thêm địa chỉ"}</h2>
            <button
              type="button"
              className="account-icon-button"
              aria-label="Đóng form"
              onClick={cancel} disabled={busy}
            >
              <X size={17} />
            </button>
          </div>
          <div className="address-fields">
            <label>
              Tên địa chỉ
              <input
                autoFocus
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={40}
                required
              />
            </label>
            <label>
              Người nhận
              <input
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                required
              />
            </label>
            <label>
              Số điện thoại
              <input
                autoComplete="tel"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </label>
            <label className="address-full">
              Địa chỉ
              <textarea
                autoComplete="street-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                minLength={10}
                maxLength={300}
                rows={2}
                required
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="account-error">
              {error}
            </p>
          )}
          <div className="address-form-actions">
            <button
              type="button"
              className="account-secondary"
              onClick={cancel} disabled={busy}
            >
              Hủy
            </button>
            <button type="submit" className="account-primary" disabled={busy||!!live&&live.addressStatus!=="ready"}>
              <Check size={15} /> Lưu địa chỉ
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
export function AccountFavorites({ onPick, productsOverride=products }: { onPick: (p: Product) => void; productsOverride?:Product[] }) {
  const a = useAccount();
  const list = productsOverride.filter((p) => a.preferences.favorites.includes(p.sku));
  return (
    <div className="account-panel">
      <h2>Món yêu thích</h2>
      {!list.length && (
        <p>
          Chưa lưu món nào. <Link to="/menu">Khám phá Menu</Link>
        </p>
      )}
      <div className="account-favorites">
        {list.map((p) => (
          <article key={p.sku}>
            <img src={p.image} alt={p.name} loading="lazy" />
            <div>
              <b>{p.name}</b>
              <p>{money(p.price)}</p>
              <div className="account-actions">
                <button className="account-primary" onClick={() => onPick(p)}>
                  Chọn món
                </button>
                <FavoriteButton product={p} />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
// UI v2: guest clicks open an accessible native dialog, not an abrupt redirect.
export function FavoriteButton({ product }: { product: Product }) {
  const a = useAccount(),
    nav = useNavigate(),
    loc = useLocation();
  const live=a.livePreferences;
  const key=live?String(product.id):product.sku;
  const selected = !!a.phone && a.preferences.favorites.includes(key);
  const [busy,setBusy]=useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  async function click() {
    if(busy)return;
    if (!a.phone) {
      dialog.current?.showModal();
      return;
    }
    try {
      setBusy(true);
      if(live)await live.toggleFavorite(key);else a.toggleFavorite(key);
      setError("");
    } catch(e) {
      setError(e instanceof Error?e.message:"Không thể lưu món.");
    }finally{setBusy(false);}
  }
  return (
    <>
      <button
        type="button"
        className="account-favorite-button"
        title={selected ? "Bỏ yêu thích" : "Yêu thích"}
        aria-label={(selected ? "Bỏ yêu thích " : "Yêu thích ") + product.name}
        aria-pressed={selected}
        disabled={busy||!!a.phone&&!!live&&(live.favoriteBusy||live.favoriteStatus!=="ready")}
        onClick={()=>void click()}
      >
        <Heart size={19} fill={selected ? "currentColor" : "none"} />
      </button>
      {!a.phone && (
        <dialog
          ref={dialog}
          className="favorite-login-dialog"
          aria-labelledby={titleId}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
        >
          <div className="favorite-login-content">
            <button
              type="button"
              className="account-icon-button favorite-close"
              aria-label="Đóng"
              onClick={() => dialog.current?.close()}
            >
              <X size={19} />
            </button>
            <div className="auth-avatar">
              <Heart size={24} />
            </div>
            <h2 id={titleId}>Đăng nhập để lưu món</h2>
            <p>Đăng nhập tài khoản để lưu món yêu thích của bạn.</p>
            <button
              type="button"
              className="account-primary"
              onClick={() => {
                dialog.current?.close();
                nav("/login?returnTo=" + encodeURIComponent(loc.pathname));
              }}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              className="account-secondary"
              onClick={() => dialog.current?.close()}
            >
              Để sau
            </button>
          </div>
        </dialog>
      )}
      {error && (
        <small className="favorite-error" role="alert">
          {error}
        </small>
      )}
    </>
  );
}
