import { useState, useRef, useId, useEffect, type FormEvent } from "react";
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
  const server=account.livePreferences;
  const [saving,setSaving]=useState(false);
  const defaultLock=useRef(false);
  const [defaultBusy,setDefaultBusy]=useState<string|null>(null);
  const touched=useRef(false);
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
  // Default can arrive after checkout mounts. Never overwrite manually edited fields.
  useEffect(()=>{
    if(!live||!signedIn||touched.current||server?.addressStatus!=="ready")return;
    const row=account.preferences.addresses.find(x=>x.id===account.preferences.defaultAddressId);
    if(row){setDelivery(old=>old.name===row.name&&old.phone===row.phone&&old.address===row.address?old:asDelivery(row));setSelectedId(row.id);}
  },[live,signedIn,server?.addressStatus,account.preferences.defaultAddressId,account.preferences.addresses]);
  const change = (key: keyof Delivery, value: string) => {
    touched.current=true;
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
    touched.current=true;
    setDelivery(asDelivery(row));
    setSelectedId(row.id);
    close();
  };
  async function setDefault(row: Address) {
    if(defaultLock.current||saving||server?.addressBusy||row.id===account.preferences.defaultAddressId)return;
    defaultLock.current=true;setDefaultBusy(row.id);setError("");
    // Changing the address book default is not the same as selecting the delivery address.
    touched.current=true;
    try {
      if(server)await server.defaultAddress(row.id);
      else account.update({...account.preferences,defaultAddressId:row.id});
    }catch(e){setError(e instanceof Error?e.message:"Không thể đặt địa chỉ mặc định.");}
    finally{defaultLock.current=false;setDefaultBusy(null);}
  }
  const startNew = () => {
    setDraft({ ...delivery });
    setLabel("Nhà");
    setMakeDefault(!account.preferences.addresses.length);
    setError("");
    setMode("new");
  };
  async function save(e: FormEvent<HTMLFormElement>) {
    // Portal events also bubble through React parents. Stop them before checkout's submit handler.
    e.preventDefault();
    e.stopPropagation();
    if(saving)return;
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
      setSaving(true);
      if(server){const row=await server.addAddress({label:title,name,phone,address},makeDefault);select(row);return;}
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
    } catch(e) {
      setError(e instanceof Error?e.message:"Không thể lưu địa chỉ. Vui lòng thử lại.");
    }finally{setSaving(false);}
  }
  return (
    <>
      {signedIn && (
        <div className="checkout-address-toolbar">
          <span>
            {selectedId ? "Địa chỉ đã chọn từ sổ" : "Nhập địa chỉ giao hàng"}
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
      {signedIn&&server?.addressStatus==="error"&&<p className="checkout-address-error" role="alert">{server.addressError} <button type="button" className="account-secondary" onClick={()=>void server.refreshAddresses()}>Tải lại sổ địa chỉ</button></p>}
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
                    {server?.addressStatus==="loading"&&<p>Đang tải sổ địa chỉ…</p>}
                    {server?.addressStatus==="error"&&<p role="alert">{server.addressError} <button type="button" onClick={()=>void server.refreshAddresses()}>Tải lại</button></p>}
                    {(!server||server.addressStatus==="ready")&&!account.preferences.addresses.length && (
                      <p className="checkout-address-muted">
                        Chưa có địa chỉ trong sổ.
                      </p>
                    )}
                    {account.preferences.addresses.map((row) => (
                      <div key={row.id} className={"checkout-address-option-card"+(selectedId===row.id?" selected":"")}>
                      <button
                        type="button"
                        className="checkout-address-option"
                        aria-pressed={selectedId===row.id}
                        disabled={!!defaultBusy}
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
                      {row.id!==account.preferences.defaultAddressId&&<button
                        type="button"
                        className="checkout-address-set-default"
                        disabled={!!defaultBusy||saving||!!server&&(server.addressBusy||server.addressStatus!=="ready")}
                        onClick={()=>void setDefault(row)}
                      >{defaultBusy===row.id?"Đang lưu…":"Đặt làm mặc định"}</button>}
                      </div>
                    ))}
                  </div>
                  {error&&<p role="alert" className="checkout-address-error">{error}</p>}
                  <button
                    type="button"
                    className="checkout-address-primary"
                    disabled={!!defaultBusy||!!server&&(server.addressStatus!=="ready"||account.preferences.addresses.length>=10)}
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
                    <button type="submit" className="checkout-address-primary" disabled={saving||!!server&&(server.addressBusy||server.addressStatus!=="ready")}>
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
