import { useState, useRef, useId, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { MapPin, Plus, X, Check } from "lucide-react";
import { useAccount } from "../account/AccountContext";
import type { Address } from "../account/accountStore";
import { newLocalId } from "../account/registration";
import { normalizePhone } from "../services/policy";

type Delivery = Pick<Address, "name" | "phone" | "address">;
type Mode = "saved" | "new";
const empty: Delivery = { name: "", phone: "", address: "" };
const asDelivery = (a: Delivery): Delivery => ({
  name: a.name,
  phone: a.phone,
  address: a.address,
});

// UI FIX v4: editable delivery fields are the only source of submitted delivery data.
// No change to default address unless the customer explicitly requests it.
export default function CheckoutDeliveryFields({live=false}:{live?:boolean}={}) {
  const account = useAccount();
  const signedIn = !!account.phone;
  const initial = () => {
    const row = signedIn
      ? account.preferences.addresses.find(
          (x) => x.id === account.preferences.defaultAddressId,
        )
      : undefined;
    return row
      ? asDelivery(row)
      : {
          ...empty,
          name: account.displayName ?? account.member?.name ?? "",
          phone: signedIn ? account.phone : "",
        };
  };
  const [delivery, setDelivery] = useState<Delivery>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    signedIn
      ? (account.preferences.addresses.find(
          (x) => x.id === account.preferences.defaultAddressId,
        )?.id ?? null)
      : null,
  );
  const [mode, setMode] = useState<Mode>("saved");
  const [draft, setDraft] = useState<Delivery>(empty),
    [label, setLabel] = useState("Nhà"),
    [makeDefault, setMakeDefault] = useState(false),
    [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    heading = useId();
  const change = (key: keyof Delivery, value: string) => {
    setDelivery((old) => ({ ...old, [key]: value }));
    setSelectedId(null);
  };
  const editDraft = (key: keyof Delivery, value: string) =>
    setDraft((old) => ({ ...old, [key]: value }));
  const open = () => {
    setMode("saved");
    setError("");
    dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();
  const select = (row: Address) => {
    setDelivery(asDelivery(row));
    setSelectedId(row.id);
    close();
  };
  const startNew = () => {
    setDraft({ ...delivery });
    setLabel("Nhà");
    setMakeDefault(!account.preferences.addresses.length);
    setError("");
    setMode("new");
  };
  function save(e: FormEvent<HTMLFormElement>) {
    // Portal events also bubble through React parents. Stop them before checkout's submit handler.
    e.preventDefault();
    e.stopPropagation();
    setError("");
    if (!signedIn) {
      setError("Vui lòng đăng nhập để lưu địa chỉ.");
      return;
    }
    const name = draft.name.trim(),
      phone = normalizePhone(draft.phone),
      address = draft.address.trim(),
      title = label.trim();
    if (
      !name ||
      name.length > 80 ||
      !phone ||
      address.length < 10 ||
      address.length > 300 ||
      !title ||
      title.length > 40
    ) {
      setError("Vui lòng nhập đầy đủ tên, số điện thoại và địa chỉ hợp lệ.");
      return;
    }
    try {
      const row: Address = {
        id: newLocalId(),
        label: title,
        name,
        phone,
        address,
      };
      const old = account.preferences;
      const hasDefault = old.addresses.some(
        (x) => x.id === old.defaultAddressId,
      );
      account.update({
        ...old,
        addresses: [...old.addresses, row],
        defaultAddressId:
          makeDefault || !hasDefault ? row.id : old.defaultAddressId,
      });
      select(row);
    } catch {
      setError("Không thể lưu địa chỉ. Vui lòng thử lại.");
    }
  }
  return (
    <>
      {signedIn && (
        <div className="checkout-address-toolbar">
          <span>
            {selectedId ? "Địa chỉ đã chọn từ sổ" : "Nhập địa chỉ giao hàng"}{live?" (sổ theo phiên)":""}
          </span>
          <button
            type="button"
            ref={trigger}
            onClick={open}
            className="checkout-address-trigger"
          >
            <MapPin size={15} /> Chọn địa chỉ
          </button>
        </div>
      )}
      <label>
        Họ tên người nhận
        <input
          name="name"
          value={delivery.name}
          onChange={(e) => change("name", e.target.value)}
          placeholder="Nhập họ tên"
          autoComplete="name"
          maxLength={80}
          required
        />
      </label>
      <label>
        Số điện thoại
        <input
          name="phone"
          value={delivery.phone}
          onChange={(e) => change("phone", e.target.value)}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          pattern="0[0-9]{9}"
          title="Nhập số điện thoại gồm 10 chữ số, bắt đầu bằng 0"
          placeholder="09xxxxxxxx"
          required
        />
      </label>
      <label>
        Địa chỉ giao hàng
        <textarea
          name="address"
          value={delivery.address}
          onChange={(e) => change("address", e.target.value)}
          autoComplete="street-address"
          minLength={10}
          maxLength={300}
          placeholder="Số nhà, tên đường, phường/xã..."
          required
        />
      </label>
      {signedIn &&
        createPortal(
          <dialog
            ref={dialog}
            className="checkout-address-dialog"
            aria-labelledby={heading}
            onClose={() => trigger.current?.focus()}
            onClick={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <div className="checkout-address-body">
              <header>
                <h2 id={heading}>
                  {mode === "saved" ? "Chọn địa chỉ giao hàng" : "Thêm địa chỉ"}
                </h2>
                <button
                  type="button"
                  className="checkout-address-close"
                  aria-label="Đóng"
                  onClick={close}
                >
                  <X size={19} />
                </button>
              </header>
              {mode === "saved" ? (
                <>
                  <div className="checkout-address-list">
                    {!account.preferences.addresses.length && (
                      <p className="checkout-address-muted">
                        Chưa có địa chỉ trong sổ.
                      </p>
                    )}
                    {account.preferences.addresses.map((row) => (
                      <button
                        type="button"
                        key={row.id}
                        className={
                          "checkout-address-option" +
                          (selectedId === row.id ? " selected" : "")
                        }
                        onClick={() => select(row)}
                      >
                        <MapPin size={17} />
                        <span>
                          <b>
                            {row.label}
                            {row.id ===
                              account.preferences.defaultAddressId && (
                              <small className="checkout-address-default">
                                Mặc định
                              </small>
                            )}
                          </b>
                          <span>
                            {row.name} · {row.phone}
                          </span>
                          <span>{row.address}</span>
                        </span>
                        {selectedId === row.id && <Check size={17} />}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="checkout-address-primary"
                    onClick={startNew}
                  >
                    <Plus size={16} /> Thêm vào sổ địa chỉ
                  </button>
                </>
              ) : (
                <form className="checkout-address-new" onSubmit={save}>
                  <label>
                    Tên địa chỉ
                    <input
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      required
                      maxLength={40}
                    />
                  </label>
                  <label>
                    Người nhận
                    <input
                      autoComplete="name"
                      value={draft.name}
                      onChange={(e) => editDraft("name", e.target.value)}
                      required
                      maxLength={80}
                    />
                  </label>
                  <label>
                    Số điện thoại
                    <input
                      type="tel"
                      autoComplete="tel"
                      value={draft.phone}
                      onChange={(e) => editDraft("phone", e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Địa chỉ
                    <textarea
                      autoComplete="street-address"
                      rows={2}
                      value={draft.address}
                      onChange={(e) => editDraft("address", e.target.value)}
                      required
                      minLength={10}
                      maxLength={300}
                    />
                  </label>
                  <label className="checkout-address-check">
                    <input
                      type="checkbox"
                      checked={makeDefault}
                      onChange={(e) => setMakeDefault(e.target.checked)}
                    />{" "}
                    Đặt làm mặc định
                  </label>
                  {error && (
                    <p role="alert" className="checkout-address-error">
                      {error}
                    </p>
                  )}
                  <div className="checkout-address-actions">
                    <button
                      type="button"
                      className="checkout-address-secondary"
                      onClick={() => {
                        setMode("saved");
                        setError("");
                      }}
                    >
                      Quay lại
                    </button>
                    <button type="submit" className="checkout-address-primary">
                      Lưu và sử dụng
                    </button>
                  </div>
                </form>
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
