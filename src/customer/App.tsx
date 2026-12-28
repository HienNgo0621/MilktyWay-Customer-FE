// D01–D15: incremental Customer-only upgrade; demo and API contract kept separate.
import {LiveAuthProvider,useLiveAuth,LiveLogin,LiveAccountLayout,LiveProfile,LiveAddresses,LiveFavorites,LiveLookup,LiveOrders,MemberQuoteInfo,AuthStatus,paymentTestEnabled} from "./account/LiveAccount";
import SortDropdown from "./SortDropdown";
import {LiveComplaints,LiveLoyalty} from "./account/LiveAccountExtras";
import {AccountProvider,useAccount} from './account/AccountContext';
import {AccountLogin,AccountLayout,AccountOverview,AccountProfile,AccountAddresses,AccountFavorites,FavoriteButton,AccountComplaint} from './account/AccountPages';
import {getSession} from './account/accountStore';
import {memberDiscount,unitPrice as getUnitPrice,TOPPINGS,SUGAR,ICE,normalizePhone} from './services/policy';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import LiveProductDialog from "./LiveProductDialog";
import {liveMode,apiUrl} from "./services/mode";
import {liveApi,useLiveCatalog,useLiveQuote} from "./services/liveHooks";
import {ApiError,messageOf,validateQuote,quoteProblem,quoteSignature,type Variant,type Selection,type OrderInput,type QuoteMember} from "./services/liveApi";
import {toProduct,toOrder,menuAvailable,selectionError,localUnit,optionName,serverPricedItems} from "./services/liveAdapters";
import {readCart,writeCart,readPending,preparePending,clearPending,type Pending} from "./services/liveSession";
import PaymentQrModal, { type PaymentSession } from "./PaymentQrModal";
import {
  ORDER_STORAGE_KEY,
  loadOrders,
  saveOrders,
} from "./mockStore";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  FaFacebookF,
  FaTwitter,
  FaGoogle,
  FaInstagram,
  FaLinkedinIn,
  FaGithub,
} from "react-icons/fa";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Coffee,
  CreditCard,
  CircleHelp,
  Gift,
  Heart,
  Home,
  MapPin,
  Menu as MenuIcon,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Truck,
  UserRound,
  X,
  Mail,
  Phone,
  Printer,
} from "lucide-react";
import {
  getMemberTierFromPoints,
  availableAt,
  branches,
  categoryLabels,
  money,
  products,
  demoMembers,
  memberTierLabels,
  type MemberPointTransaction,
  type Branch,
  type CartItem,
  type Category,
  type Order,
  type OrderStatus,
  type Product,
  type OrderActionRequest,
  type OrderComplaint,
  type PaymentMethod,
  type MemberProfile,
} from "./data";
import TraCuuPage from "./TraCuuPage";
import CheckoutDeliveryFields from "./checkout/CheckoutDeliveryFields";
import FAQsPage from "./FAQs";
import { ComplaintPage } from "./CustomerPages";

type Totals = {
  subtotal: number;
  loyalty: number;
  shipping: number;
  total: number;
  ready?: boolean;
};

// D06: direct membership discount follows Management; no voucher/campaign.
// Tính toàn bộ hóa đơn.
const getTotals = (
  items: CartItem[],
  member: MemberProfile | null,
): Totals => {
  // 1. Tổng tiền sản phẩm.
  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );

  // 2. Giảm trực tiếp theo hạng hội viên.
  // Không giảm vượt quá giá trị sản phẩm.
  const loyalty = Math.min(
    memberDiscount(subtotal, member?.tier ?? null),
    subtotal,
  );

  // 3. Chính sách giao hàng được giữ nguyên.
  const shipping =
    subtotal === 0 || subtotal >= 150000
      ? 0
      : 15000;

  // 4. Tổng thanh toán sau khi giảm giá.
  const total = Math.max(
    0,
    subtotal - loyalty + shipping,
  );

  return {
    subtotal,
    loyalty,
    shipping,
    total,
  };
};
const readStore = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `iv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const paymentLabels: Record<Order["paymentStatus"], string> = {
  UNPAID: "Chưa thanh toán",
  PENDING: "Đang chờ thanh toán",
  PAID: "Đã thanh toán",
  FAILED: "Thanh toán thất bại",
  REFUND_PENDING: "Đang chờ hoàn tiền",
  REFUNDED: "Đã hoàn tiền",
};

function DemoApp() {
  const navigate = useNavigate();
  const location = useLocation();
  // D07: restore canonical branch; old regional IDs are explicit migration assumptions.
  const [branch,setBranch] = useState<Branch|null>(()=>{const previous=readStore<Branch|null>('MilktyWay-branch',null);const aliases:Record<string,string>={q1:'CN01',q3:'CN02',bt:'CN05'};return branches.find(b=>b.id===(aliases[previous?.id??'']??previous?.id))??null;});
  // D02: keep newly registered demo members after reload; preserve original seed members.
  const [members,setMembers]=useState<MemberProfile[]>(()=>{const saved=readStore<MemberProfile[]>('MilktyWay-members',[]);const rows=new Map<string,MemberProfile>();for(const m of [...demoMembers,...(Array.isArray(saved)?saved:[])]){const phone=normalizePhone(m.phone);if(phone)rows.set(phone,{...m,phone,tier:getMemberTierFromPoints(m.points)});}return [...rows.values()];});
  const [accountPhone,setAccountPhone]=useState(getSession);
  const saveAccountProfile=(member:MemberProfile)=>{
    const phone=normalizePhone(member.phone);if(!phone)throw Error('SĐT không hợp lệ');
    const existing=members.find(m=>normalizePhone(m.phone)===phone);
    if(existing&&existing.id!==member.id)throw Error('SĐT đã tồn tại');
    const next=existing?members.map(m=>m.id===member.id?{...m,name:member.name,email:member.email}:m):[...members,member];
    localStorage.setItem('MilktyWay-members',JSON.stringify(next));setMembers(next);
  };
  // Old cart is retained at the legacy key; new prices/options require re-selection.
  const [cart,setCart]=useState<CartItem[]>(()=>readStore('MilktyWay-cart-v4',[]));
  const [orders, setOrders] = useState<Order[]>(() => loadOrders());
  const [lastOrder, setLastOrder] = useState<Order | null>(() =>
    readStore("MilktyWay-last-order", null),
  );
  // =====================================================
  // CENTRALIZED ORDER STATE
  // orders là nguồn dữ liệu chính.
  // ordersRef giúp các hàm luôn đọc được dữ liệu mới nhất.
  // =====================================================

  const ordersRef = useRef<Order[]>(orders);

  // Thay thế toàn bộ danh sách đơn hàng.
  const replaceOrders = (nextOrders: Order[]) => {
    ordersRef.current = nextOrders;
    setOrders(nextOrders);
  };

  // Cập nhật một đơn hàng theo ID.
  // Hàm trả về object mới sau khi cập nhật thành công.
  const updateOrder = (
    orderId: string,
    updater: (currentOrder: Order) => Order,
  ): Order | null => {
    const currentOrder = ordersRef.current.find(
      (order) => order.id === orderId,
    );

    if (!currentOrder) {
      return null;
    }

    const updatedOrder = updater(currentOrder);

    const nextOrders = ordersRef.current.map((order) =>
      order.id === orderId ? updatedOrder : order,
    );

    replaceOrders(nextOrders);

    // Đồng bộ đơn hàng vừa cập nhật nếu đang là đơn gần nhất.
    setLastOrder((currentLastOrder) =>
      currentLastOrder?.id === orderId ? updatedOrder : currentLastOrder,
    );

    return updatedOrder;
  };
  useEffect(()=>{localStorage.setItem('MilktyWay-members',JSON.stringify(members));},[members]);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [branchOpen, setBranchOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("COD");
  // Phiên thanh toán QR hiện tại
  const [paymentSession, setPaymentSession] = useState<PaymentSession | null>(
    null,
  );

  // ID đơn hàng đang chờ thử lại.
  // Dùng để không tạo đơn hàng trùng khi khách retry.
  const [retryPaymentOrderId, setRetryPaymentOrderId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    localStorage.setItem("MilktyWay-branch", JSON.stringify(branch));
  }, [branch]);
  useEffect(() => {
    localStorage.setItem("MilktyWay-cart-v4", JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    const saved = saveOrders(orders);

    if (!saved) {
      console.error("Không thể lưu danh sách đơn hàng.");
    }
  }, [orders]);
  // =====================================================
  // CROSS-TAB ORDER SYNCHRONIZATION
  // Đồng bộ khi localStorage thay đổi từ tab khác.
  // =====================================================

  useEffect(() => {
    const handleOrdersStorage = (event: StorageEvent) => {
      if (event.key !== ORDER_STORAGE_KEY && event.key !== null) {
        return;
      }

      // Nếu key bị xóa hoặc localStorage.clear() được gọi.
      // Không gọi loadOrders() trong trường hợp này vì
      // loadOrders có thể khởi tạo lại mock data.
      const nextOrders = event.newValue === null ? [] : loadOrders();

      ordersRef.current = nextOrders;
      setOrders(nextOrders);

      // Đồng bộ lastOrder nếu đơn tương ứng còn tồn tại.
      setLastOrder((currentLastOrder) => {
        if (!currentLastOrder) {
          return null;
        }

        return (
          nextOrders.find((order) => order.id === currentLastOrder.id) ?? null
        );
      });
    };

    window.addEventListener("storage", handleOrdersStorage);

    return () => {
      window.removeEventListener("storage", handleOrdersStorage);
    };
  }, []);
  useEffect(() => {
    localStorage.setItem("MilktyWay-last-order", JSON.stringify(lastOrder));
  }, [lastOrder]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    setBranchOpen(false);
    window.scrollTo({top:0,left:0,behavior:"instant"});
  }, [location.pathname]);

  const selectedItems = useMemo(
    () => cart.filter((item) => item.selected),
    [cart],
  );
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const selectedCount = selectedItems.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );
  // D02/D03: only signed-in demo account receives membership discount; guest checkout remains open.
  const matchedMember=accountPhone?members.find(m=>normalizePhone(m.phone)===accountPhone)??null:null;
  const totals = getTotals(
    selectedItems,
    matchedMember,
  );
  const openProduct = (product: Product) => {
    if (!branch) {
      setToast("Vui lòng chọn chi nhánh trước khi chọn món.");
      setBranchOpen(true);
      return;
    }
    setEditingItem(null);
    setProductToEdit(product);
  };

  const chooseBranch = (next: Branch) => {
    if(!next.open){setToast("Chi nhánh tạm ngừng phục vụ.");return;}
    if (branch && branch.id !== next.id && cart.length) {
      const confirmed = window.confirm(
        "Đổi chi nhánh sẽ xóa giỏ hàng hiện tại vì mỗi chi nhánh có tình trạng món riêng. Bạn có muốn tiếp tục?",
      );
      if (!confirmed) return;
      setCart([]);
    }
    setBranch(next);
    setBranchOpen(false);
    setToast(`Đã chọn ${next.name}`);
  };

  const addToCart = (
    product: Product,
    size: string,
    sugar: string,
    ice: string,
    toppings: string[],
    quantity: number,
  ) => {
    if (!branch || !availableAt(branch, product.id)) {
      setToast("Món hiện không có tại chi nhánh đã chọn.");
      return;
    }
    // D08: one pricing function for dialog, cart, and checkout.
    let unitPrice:number;
    try{unitPrice=getUnitPrice(product.price,size,toppings);}catch{setToast('Tùy chọn món không hợp lệ.');return;}
    if(!SUGAR.includes(sugar)||!ICE.includes(ice)||!Number.isInteger(quantity)||quantity<1||quantity>20){setToast('Tùy chọn hoặc số lượng không hợp lệ.');return;}
    const detail =
      product.category === "combo"
        ? `Combo · ${sugar} đường · ${ice}`
        : `${size} · ${sugar} đường · ${ice}${toppings.length ? ` · ${toppings.join(", ")}` : ""}`;
    if (editingItem) {
      setCart((items) =>
        items.map((item) =>
          item.id === editingItem.id
            ? {
              ...item,
              size,
              sugar,
              ice,
              toppings,
              detail,
              unitPrice,
              quantity,
            }
            : item,
        ),
      );
      setEditingItem(null);
      setToast("Đã cập nhật món trong giỏ hàng.");
    } else {
      setCart((items) => [
        ...items,
        {
          id: uid(),
          productId: product.id,
          sku: product.sku,
          name: product.name,
          image: product.image,
          detail,
          size,
          sugar,
          ice,
          toppings,
          unitPrice,
          quantity,
          selected: true,
        },
      ]);
      setToast("Đã thêm món vào giỏ hàng.");
    }
    setProductToEdit(null);
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((items) =>
      items.flatMap((item) => {
        if (item.id !== id) return [item];
        const next = item.quantity + delta;
        return next > 0 ? [{ ...item, quantity: Math.min(20, next) }] : [];
      }),
    );
  };
  const toggleItem = (id: string) =>
    setCart((items) =>
      items.map((item) =>
        item.id === id ? { ...item, selected: !item.selected } : item,
      ),
    );
  const toggleAll = () => {
    const allSelected = cart.length > 0 && cart.every((item) => item.selected);
    setCart((items) =>
      items.map((item) => ({ ...item, selected: !allSelected })),
    );
  };
  const removeItem = (id: string) =>
    setCart((items) => items.filter((item) => item.id !== id));
  const finishCheckout = (order: Order) => {
    // Chỉ xóa sản phẩm sau khi đặt COD
    // hoặc thanh toán online thành công.
    setCart((items) => items.filter((item) => !item.selected));

    setLastOrder(order);

    setPaymentMethod("COD");
    setPaymentSession(null);
    setRetryPaymentOrderId(null);

    navigate("/confirmation");
  };

  const submitOrder = (form: HTMLFormElement) => {
    try {
      if (!branch || !selectedItems.length) {
        setToast("Vui lòng chọn chi nhánh và sản phẩm.");
        return;
      }

      // D08/D09: reject stale options/prices before creating a local demo order.
      const stale=selectedItems.some(item=>{const p=products.find(x=>x.sku===item.sku&&x.id===item.productId);try{return !p||!availableAt(branch,p.id)||item.unitPrice!==getUnitPrice(p.price,item.size,item.toppings)||!SUGAR.includes(item.sugar)||!ICE.includes(item.ice);}catch{return true;}});
      if(stale){setToast('Giá hoặc Menu đã thay đổi. Vui lòng chọn lại món trong giỏ.');return;}
      const data = new FormData(form);
      const now = new Date().toISOString();

      const paymentNames: Record<PaymentMethod, string> = {
        COD: "Thanh toán khi nhận hàng (COD)",
        MOMO: "Ví MoMo (demo)",
        BANK_TRANSFER: "Chuyển khoản ngân hàng (demo)",
      };

      const orderValues = {
        name: String(data.get("name") || "").trim(),
        phone: String(data.get("phone") || "").trim(),
        address: String(data.get("address") || "").trim(),
        note: String(data.get("note") || "").trim(),

        branchName: branch.name,
        branchId: branch.id,
        customerId: matchedMember?.id,

        items: selectedItems.map((item) => ({ ...item })),

        subtotal: totals.subtotal,

        // Chỉ lưu khoản giảm theo hạng hội viên.
        discount: totals.loyalty,

        shipping: totals.shipping,
        total: totals.total,

        payment: paymentNames[paymentMethod],
        paymentMethod,

        memberPhone: matchedMember?.phone,
      };

      // ==========================================
      // TRƯỜNG HỢP 1: THỬ LẠI ĐƠN ĐÃ TẠO
      // ==========================================

      if (retryPaymentOrderId) {
        const updatedOrder = updateOrder(
          retryPaymentOrderId,
          (currentOrder) => ({
            ...currentOrder,
            ...orderValues,

            paymentStatus: paymentMethod === "COD" ? "UNPAID" : "PENDING",
          }),
        );

        if (!updatedOrder) {
          setToast("Không tìm thấy đơn hàng cần thử lại.");
          return;
        }

        if (paymentMethod === "COD") {
          finishCheckout(updatedOrder);
          return;
        }

        setPaymentSession({
          orderId: updatedOrder.id,
          expiresAt: Date.now() + 5 * 60 * 1000,
          status: "PENDING",
        });

        setToast("Đã tạo lại phiên thanh toán.");
        return;
      }

      // ==========================================
      // TRƯỜNG HỢP 2: TẠO ĐƠN HÀNG MỚI
      // ==========================================

      const next: Order = {
        id: `IV-${uid()}`,
        createdAt: now,

        ...orderValues,

        status: "PENDING_CONFIRMATION",

        paymentStatus: paymentMethod === "COD" ? "UNPAID" : "PENDING",

        statusHistory: [
          {
            status: "PENDING_CONFIRMATION",
            at: now,
            note: "Đơn hàng đã được tạo.",
          },
        ],

        actionRequests: [],
        complaints: [],
      };

      replaceOrders([next, ...ordersRef.current]);

      // COD: hoàn tất bước đặt hàng.
      if (paymentMethod === "COD") {
        finishCheckout(next);
        return;
      }

      // Online: chưa xóa giỏ, chưa mở hóa đơn.
      setLastOrder(null);

      setRetryPaymentOrderId(next.id);

      setPaymentSession({
        orderId: next.id,
        expiresAt: Date.now() + 5 * 60 * 1000,
        status: "PENDING",
      });

      setToast("Vui lòng hoàn tất thanh toán trong vòng 5 phút.");
    } catch (error) {
      console.error("Lỗi khi tạo đơn hàng:", error);
      setToast("Không thể tạo đơn hàng. Vui lòng thử lại.");
    }
  };

  // Giao dịch hết hạn hoặc khách chủ động hủy.
  const failQrPayment = (orderId: string, reason: string) => {
    const updatedOrder = updateOrder(orderId, (currentOrder) => ({
      ...currentOrder,
      paymentStatus: "FAILED",
    }));

    if (!updatedOrder) return;

    setPaymentSession({
      orderId,
      expiresAt: 0,
      status: "FAILED",
      failureReason: reason,
    });

    setRetryPaymentOrderId(orderId);

    setToast("Thanh toán thất bại. Bạn có thể thử lại.");
  };

  // Khách bấm thử lại trong Modal.
  const retryQrPayment = (orderId: string) => {
    const updatedOrder = updateOrder(orderId, (currentOrder) => ({
      ...currentOrder,
      paymentStatus: "PENDING",
    }));

    if (!updatedOrder) return;

    setRetryPaymentOrderId(orderId);

    setPaymentSession({
      orderId,
      expiresAt: Date.now() + 5 * 60 * 1000,
      status: "PENDING",
    });
  };

  // Chỉ mô phỏng thành công khi khách bấm nút này.
  const completeQrPayment = (orderId: string) => {
    const updatedOrder = updateOrder(orderId, (currentOrder) => ({
      ...currentOrder,
      paymentStatus: "PAID",
    }));

    if (!updatedOrder) {
      setToast("Không tìm thấy đơn hàng.");
      return;
    }

    setToast("Thanh toán mô phỏng thành công.");

    finishCheckout(updatedOrder);
  };

  const mockPaymentResult = (orderId: string, result: "PAID" | "FAILED") => {
    try {
      const updatedOrder = updateOrder(orderId, (currentOrder) => ({
        ...currentOrder,
        paymentStatus: result,
      }));

      if (!updatedOrder) {
        setToast("Không tìm thấy đơn hàng.");
        return;
      }

      setToast(
        result === "PAID"
          ? "Đã mô phỏng thanh toán thành công."
          : "Đã mô phỏng thanh toán thất bại.",
      );
    } catch (error) {
      console.error("Lỗi cập nhật trạng thái thanh toán demo:", error);

      setToast("Không thể cập nhật trạng thái thanh toán.");
    }
  };

  const requestOrderAction = (
    orderId: string,
    type: OrderActionRequest["type"],
    reason: string,
  ): Order | null => {
    try {
      // Luôn lấy dữ liệu mới nhất từ ordersRef.
      const targetOrder = ordersRef.current.find(
        (order) => order.id === orderId,
      );

      if (!targetOrder) {
        setToast("Không tìm thấy đơn hàng.");
        return null;
      }

      const canRequest =
        targetOrder.status === "PENDING_CONFIRMATION" ||
        targetOrder.status === "CONFIRMED";

      if (!canRequest) {
        setToast("Đơn hàng đã chuyển sang pha chế hoặc không còn đủ điều kiện đổi/hủy.");
        return null;
      }

      // UI FIX v4: cancellation is based on order status, not elapsed time.

      // Không cho gửi nhiều yêu cầu khi yêu cầu trước
      // vẫn đang chờ cửa hàng xử lý.
      const hasPendingRequest = targetOrder.actionRequests.some(
        (request) => request.requestStatus === "PENDING",
      );

      if (hasPendingRequest) {
        setToast("Đơn hàng đã có yêu cầu đang chờ xử lý.");
        return null;
      }

      const now = new Date().toISOString();

      const request: OrderActionRequest = {
        id: uid(),
        type,
        reason,
        createdAt: now,
        requestStatus: "PENDING",
      };

      const updatedOrder = updateOrder(orderId, (currentOrder) => {
        const nextStatus =
          type === "CANCEL" ? "CANCEL_REQUESTED" : currentOrder.status;

        return {
          ...currentOrder,

          status: nextStatus,

          actionRequests: [...currentOrder.actionRequests, request],

          statusHistory:
            type === "CANCEL"
              ? [
                ...currentOrder.statusHistory,
                {
                  status: "CANCEL_REQUESTED",
                  at: now,
                  note: "Khách hàng đã gửi yêu cầu hủy đơn.",
                },
              ]
              : currentOrder.statusHistory,
        };
      });

      if (!updatedOrder) {
        setToast("Không thể cập nhật đơn hàng.");
        return null;
      }

      setToast("Đã ghi nhận yêu cầu của bạn.");

      return updatedOrder;
    } catch (error) {
      console.error("Lỗi khi gửi yêu cầu đổi/hủy đơn:", error);

      setToast("Không thể gửi yêu cầu. Vui lòng thử lại.");

      return null;
    }
  };

  const settleMemberPoints = (order: Order) => {
    if (!order.memberPhone || order.status!=="COMPLETED" || order.paymentStatus!=="PAID") return;

    const phone = order.memberPhone.replace(/\D/g, "");

    // Chính sách tích điểm hiện tại:
    // 10.000đ giá trị đơn hàng = 1 điểm.
    const pointsEarned = Math.floor(order.total / 10000);

    setMembers((currentMembers) =>
      currentMembers.map((member) => {
        if (member.phone.replace(/\D/g, "") !== phone) {
          return member;
        }

        const history = member.pointHistory ?? [];

        // Không cộng điểm hai lần cho cùng một đơn hàng.
        const alreadySettled = history.some(
          (item) => item.orderId === order.id,
        );

        if (alreadySettled) {
          return member;
        }

        const transactions: MemberPointTransaction[] = [];

        if (pointsEarned > 0) {
          transactions.push({
            id: uid(),
            createdAt: new Date().toISOString(),
            type: "EARN",
            points: pointsEarned,
            description: `Tích điểm từ đơn ${order.id}`,
            orderId: order.id,
          });
        }

        // Cập nhật tổng điểm mới.
        const nextPoints = member.points + pointsEarned;

        return {
          ...member,

          points: nextPoints,

          // Tự động cập nhật hạng khi vượt mốc điểm.
          tier: getMemberTierFromPoints(nextPoints),

          pointHistory: [...transactions, ...history],
        };
      }),
    );
  };
  const advanceOrderStatus = (orderId: string): Order | null => {
    try {
      // Lấy bản mới nhất của đơn hàng.
      const targetOrder = ordersRef.current.find(
        (order) => order.id === orderId,
      );

      if (!targetOrder) {
        setToast("Không tìm thấy đơn hàng.");
        return null;
      }

      // Các trạng thái tiếp theo.
      const nextStatusMap: Partial<Record<OrderStatus, OrderStatus>> = {
        PENDING_CONFIRMATION: "CONFIRMED",
        CONFIRMED: "PREPARING",
        PREPARING: "READY",
        READY: "DELIVERING",
        DELIVERING: "COMPLETED",
        CANCEL_REQUESTED: "CANCELLED",
      };

      const nextStatus = nextStatusMap[targetOrder.status];

      if (!nextStatus) {
        setToast("Đơn hàng đã ở trạng thái kết thúc.");
        return null;
      }

      const now = new Date().toISOString();

      const statusNotes: Partial<Record<OrderStatus, string>> = {
        CONFIRMED: "Cửa hàng đã xác nhận đơn hàng.",
        PREPARING: "Cửa hàng bắt đầu pha chế.",
        READY: "Đơn hàng đã pha chế xong.",
        DELIVERING: "Đơn hàng đang được giao đến bạn.",
        COMPLETED: "Đơn hàng đã được giao hoàn tất.",
        CANCELLED: "Cửa hàng đã xác nhận hủy đơn.",
      };

      const updatedOrder = updateOrder(orderId, (currentOrder) => {
        // Khi cửa hàng xác nhận hủy,
        // yêu cầu CANCEL đang chờ sẽ chuyển sang APPROVED.
        const updatedActionRequests =
          nextStatus === "CANCELLED"
            ? currentOrder.actionRequests.map((request) =>
              request.type === "CANCEL" && request.requestStatus === "PENDING"
                ? {
                  ...request,
                  requestStatus: "APPROVED" as const,
                }
                : request,
            )
            : currentOrder.actionRequests;

        const statusNote =
          statusNotes[nextStatus] ?? "Trạng thái đơn hàng đã được cập nhật.";

        return {
          ...currentOrder,

          status: nextStatus,

          actionRequests: updatedActionRequests,

          statusHistory: [
            ...currentOrder.statusHistory,
            {
              status: nextStatus,
              at: now,
              note: statusNote,
            },
          ],
        };
      });

      if (!updatedOrder) {
        setToast("Không thể cập nhật trạng thái đơn hàng.");
        return null;
      }

      if (nextStatus === "COMPLETED") {
        settleMemberPoints(updatedOrder);
      }

      setToast(
        `Đã chuyển trạng thái: ${statusNotes[nextStatus] ?? "Trạng thái đơn hàng đã được cập nhật."
        }`,
      );

      return updatedOrder;
    } catch (error) {
      console.error("Lỗi khi mô phỏng trạng thái đơn hàng:", error);

      setToast("Không thể cập nhật trạng thái đơn hàng.");

      return null;
    }
  };

  const createComplaint = (
    orderId: string,
    phone: string,
    category: string,
    description: string,
  ): boolean => {
    try {
      const targetOrder = ordersRef.current.find(
        (order) =>
          order.id === orderId &&
          normalizePhone(order.phone) === normalizePhone(phone) &&
          (!accountPhone || normalizePhone(order.phone) === accountPhone || normalizePhone(order.memberPhone ?? "") === accountPhone),
      );

      if (!targetOrder) {
        return false;
      }

      const complaint: OrderComplaint = {
        id: uid(),
        category,
        description,
        createdAt: new Date().toISOString(),
        complaintStatus: "OPEN",
      };

      const updatedOrder = updateOrder(orderId, (currentOrder) => ({
        ...currentOrder,
        complaints: [...currentOrder.complaints, complaint],
      }));

      return updatedOrder !== null;
    } catch (error) {
      console.error("Lỗi khi tạo khiếu nại:", error);
      return false;
    }
  };

  const qrOrder = paymentSession
    ? (orders.find((order) => order.id === paymentSession.orderId) ?? null)
    : null;

  return (
    <AccountProvider members={members} onSave={saveAccountProfile} phone={accountPhone} setPhone={phone=>{if(phone!==accountPhone){setLastOrder(null);setRetryPaymentOrderId(null);setPaymentSession(null);}setAccountPhone(phone);}}>
    <div className="app-shell">
      <div className="announcement">
        <Sparkles size={13} /> Chế độ demo · Miễn phí giao hàng cho đơn từ 150.000đ
      </div>
      <Header
        count={count}
        branch={branch}
        onBranch={() => setBranchOpen(true)}
      />
      <main className="page-shell">
        <Routes>
          <Route
            path="/"
            element={
              <HomePage
                branch={branch}
                onChooseBranch={() => setBranchOpen(true)}
                onPick={openProduct}
              />
            }
          />
          <Route
            path="/menu"
            element={
              <MenuPage
                branch={branch}
                onChooseBranch={() => setBranchOpen(true)}
                onPick={openProduct}
              />
            }
          />
          <Route
            path="/cart"
            element={
              <CartPage
                branch={branch}
                onPick={openProduct}
                cart={cart}
                selectedCount={selectedCount}
                totals={totals}
                onToggle={toggleItem}
                onToggleAll={toggleAll}
                onQuantity={updateQuantity}
                onRemove={removeItem}
                onEdit={(item) => {
                  setEditingItem(item);
                  setProductToEdit(
                    products.find((p) => p.id === item.productId) ?? null,
                  );
                }}
                onCheckout={() => navigate("/checkout")}
                onShop={() => navigate("/menu")}
              />
            }
          />

          <Route
            path="/checkout"
            element={
              <CheckoutPage
                branch={branch}
                items={selectedItems}
                count={selectedCount}
                totals={totals}
                matchedMember={matchedMember}
                paymentMethod={paymentMethod}
                onPaymentMethod={setPaymentMethod}
                onSubmit={submitOrder}
                onBack={() => navigate("/cart")}
              />
            }
          />
          <Route
            path="/confirmation"
            element={
              <ConfirmationPage
                order={lastOrder}
                onShop={() => navigate("/menu")}
                onBackToCheckout={() => navigate("/checkout")}
              />
            }
          />
          {/* D02/D05/D11/D12: account module; reuse lookup details instead of duplicate order UI. */}
          <Route path="/login" element={<AccountLogin key="login" members={members}/>}/>
          {/* UI FIX v3: explicit registration screen, same verified phone workflow. */}
          <Route path="/register" element={<AccountLogin key="register" members={members} registration/>}/>
          <Route path="/account" element={<AccountLayout><AccountProfile key={accountPhone}/></AccountLayout>}/>
          <Route path="/account/profile" element={<Navigate to="/account" replace/>}/>
          <Route path="/account/addresses" element={<AccountLayout><AccountAddresses key={accountPhone}/></AccountLayout>}/>
          <Route path="/account/favorites" element={<AccountLayout><AccountFavorites onPick={openProduct}/></AccountLayout>}/>
          <Route path="/account/orders" element={<AccountLayout><TraCuuPage key={accountPhone} accountPhone={accountPhone} orders={orders} members={members} onRequestAction={requestOrderAction} onAdvanceOrderStatus={advanceOrderStatus} demoMode={false}/></AccountLayout>}/>
          <Route path="/account/membership" element={<Navigate to="/account/orders" replace/>}/>
          {/* UI FIX v2: compact account navigation; nested support and complaints. */}
          <Route path="/account/support" element={<AccountLayout><FAQsPage inAccount/></AccountLayout>}/>
          <Route path="/account/complaints" element={<AccountLayout><AccountComplaint key={accountPhone} orders={orders} onCreateComplaint={createComplaint}/></AccountLayout>}/>
          {/* FAQ */}
          <Route
            path="/faqs"
            element={matchedMember ? <Navigate to="/account/support" replace/> : <FAQsPage />}
          />

          {/* TRANG TRA CỨU TÍCH HỢP */}
          <Route
            path="/tra-cuu"
            element={
              matchedMember ? <Navigate to="/account/orders" replace/> : <TraCuuPage
                orders={orders}
                members={members}
                onRequestAction={requestOrderAction}
                onAdvanceOrderStatus={advanceOrderStatus}
                demoMode={import.meta.env.DEV}
              />
            }
          />

          {/* CHUYỂN HƯỚNG ROUTE CŨ */}
          <Route
            path="/orders"
            element={
              <Navigate to="/tra-cuu" replace />
            }
          />

          <Route
            path="/track"
            element={
              <Navigate to="/tra-cuu" replace />
            }
          />

          <Route
            path="/member-points"
            element={
              <Navigate to="/tra-cuu" replace />
            }
          />

          <Route
            path="/membership"
            element={
              <Navigate to="/tra-cuu" replace />
            }
          />

          {/* Không còn trang voucher / khuyến mãi */}
          <Route
            path="/promotions"
            element={
              <Navigate to="/menu" replace />
            }
          />

          {/* Khiếu nại vẫn là chức năng độc lập */}
          <Route
            path="/complaints"
            element={
              matchedMember ? <Navigate to="/account/complaints" replace/> : <ComplaintPage
                orders={orders}
                onCreateComplaint={createComplaint}
              />
            }
          />
          {/* Trang không tìm thấy */}
          <Route
            path="*"
            element={<NotFound />}
          />
        </Routes>
      </main>
      <BottomNav count={count} />
      <Footer />
      {branchOpen && (
        <BranchDialog
          current={branch}
          onClose={() => setBranchOpen(false)}
          onChoose={chooseBranch}
        />
      )}
      {productToEdit && (
        <ProductDialog
          product={productToEdit}
          initial={editingItem}
          onClose={() => {
            setProductToEdit(null);
            setEditingItem(null);
          }}
          onAdd={addToCart}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
        </div>
      )}
      {paymentSession && qrOrder && (
        <PaymentQrModal
          key={`${paymentSession.orderId}-${paymentSession.expiresAt}`}
          order={qrOrder}
          session={paymentSession}
          onExpired={() =>
            failQrPayment(
              paymentSession.orderId,
              "Đã hết thời gian thanh toán 5 phút.",
            )
          }
          onCancel={() =>
            failQrPayment(
              paymentSession.orderId,
              "Bạn đã hủy giao dịch thanh toán.",
            )
          }
          onSuccess={() => completeQrPayment(paymentSession.orderId)}
          onRetry={() => retryQrPayment(paymentSession.orderId)}
          onChooseOtherMethod={() => {
            setRetryPaymentOrderId(paymentSession.orderId);
            setPaymentSession(null);
          }}
        />
      )}
    </div>
    </AccountProvider>
  );
}


// Live runtime deliberately does not read/write mock orders, member records or OTP sessions.
const CatalogContext=createContext({products,branches,labels:categoryLabels as Record<string,string>,live:false});
function useCatalog(){return useContext(CatalogContext);}
function LiveApp(){
 const auth=useLiveAuth(),account=useAccount();
 const actorId=auth.isMemberSession?auth.profile?.id??"":"",authReady=auth.status==="guest"||auth.status==="signed";
 const [paymentMethod,setPaymentMethod]=useState<PaymentMethod>("COD");
 const navigate=useNavigate(),location=useLocation();
 const [initial]=useState(()=>readCart(apiUrl));
 const [branchId,setBranchId]=useState(initial.branchId),[cart,setCart]=useState<CartItem[]>(initial.items);
 const [branchOpen,setBranchOpen]=useState(false),[toast,setToast]=useState("");
 const [lastOrder,setLastOrder]=useState<Order|null>(null);
 useEffect(()=>{setLastOrder(null);},[actorId]);
 const [editingItem,setEditingItem]=useState<CartItem|null>(null),[productToEdit,setProductToEdit]=useState<Product|null>(null);
 const [submitting,setSubmitting]=useState(false),submitLock=useRef(false),detailRequest=useRef<AbortController|null>(null);
 const [pending,setPending]=useState<Pending|null>(null),[storageError,setStorageError]=useState("");
 const catalog=useLiveCatalog(branchId),branch=catalog.branch;
 const selected=useMemo(()=>cart.filter(i=>i.selected),[cart]);
 const quoteState=useLiveQuote(branch,selected,catalog.usable,catalog.menu?.generatedAt,actorId+":"+(auth.isMemberSession?"ACTIVE":"GUEST"),actorId?auth.client.access:undefined,authReady);
 const quote=quoteState.quote;
 const quoteReady=!!quote&&!quoteState.error&&!quoteState.loading;
 const priced=useMemo(()=>quoteReady&&quote?serverPricedItems(selected,quote):selected,[selected,quoteReady,quote]);
 const displayCart=useMemo(()=>cart.map(i=>priced.find(p=>p.id===i.id)??i),[cart,priced]);
 const totals:Totals=quoteReady&&quote?{subtotal:quote.subtotalVnd,loyalty:quote.memberDiscountVnd+quote.promotionDiscountVnd,shipping:quote.shippingFeeVnd,total:quote.totalVnd,ready:true}:{subtotal:0,loyalty:0,shipping:0,total:0,ready:!selected.length};
 const count=cart.reduce((sum,i)=>sum+i.quantity,0),selectedCount=selected.reduce((sum,i)=>sum+i.quantity,0);
 useEffect(()=>{try{const p=readPending(apiUrl);setPending(p);if(p?.paymentMethod)setPaymentMethod(p.paymentMethod);}catch(e){setStorageError(messageOf(e));}},[]);
 useEffect(()=>{try{writeCart(apiUrl,branchId,cart);}catch(e){setStorageError("Không thể lưu giỏ hàng phiên hiện tại. Hãy bật lưu trữ trình duyệt trước khi đặt hàng.");}},[branchId,cart]);
 useEffect(()=>{setBranchOpen(false);detailRequest.current?.abort();setProductToEdit(null);setEditingItem(null);window.scrollTo({top:0,left:0,behavior:"instant"});},[location.pathname]);
 useEffect(()=>()=>detailRequest.current?.abort(),[]);
 useEffect(()=>{if(!toast)return;const t=window.setTimeout(()=>setToast(""),5000);return()=>window.clearTimeout(t);},[toast]);
 const locked=()=>{if(submitLock.current||pending||storageError){setToast("Đơn hàng đang chờ xác nhận kết quả. Hãy thử lại yêu cầu trước khi sửa giỏ hàng.");return true;}return false;};
 const chooseBranch=(next:Branch)=>{
  if(locked()||!next.open)return;
  if(branchId!==next.id&&cart.length){if(!window.confirm("Đổi chi nhánh sẽ xóa giỏ hàng hiện tại. Bạn có muốn tiếp tục?"))return;setCart([]);}
  detailRequest.current?.abort();setProductToEdit(null);setEditingItem(null);setBranchId(next.id);setBranchOpen(false);
 };
 const openProduct=async(product:Product,item:CartItem|null=null)=>{
  if(locked())return;
  if(!branch){setToast("Vui lòng chọn chi nhánh trước khi chọn món.");setBranchOpen(true);return;}
  if(!catalog.usable||!catalog.menu){setToast("Menu chi nhánh chưa sẵn sàng. Vui lòng tải lại.");return;}
  if(!menuAvailable(product,branch)){setToast("Món hiện không khả dụng.");return;}
  detailRequest.current?.abort();const abort=new AbortController();detailRequest.current=abort;
  try{
   if(typeof product.id!=="string")throw Error("ID món không hợp lệ.");
   const row=await liveApi.product(branch.id,product.id,abort.signal);
   if(row.id!==product.id)throw Error("Chi tiết món không đúng ID.");
   const fresh=toProduct(row,catalog.menu);
   if(!menuAvailable(fresh,branch))throw Error("Món tạm hết tại chi nhánh.");
   if(!abort.signal.aborted){setEditingItem(item);setProductToEdit(fresh);}
  }catch(e){if(!abort.signal.aborted){setToast(messageOf(e));catalog.refresh();}}
 };
 const addToCart=(p:Product,v:Variant,options:Selection[],quantity:number)=>{
  if(locked()||!catalog.usable||!branch)return;
  const error=selectionError(p,v,options,quantity),price=localUnit(p,v,options);
  if(error||price===null){setToast(error||"Chưa có giá.");return;}
  if(!editingItem&&cart.length>=50){setToast("Giỏ hàng đã đạt 50 dòng món.");return;}
  const display=options.map(o=>optionName(p,o.optionValueId)+(o.quantity>1?` ×${o.quantity}`:""));
  const row:CartItem={id:editingItem?.id??uid(),productId:p.id,variantId:v.id,sku:v.sku,name:p.name,image:p.image,size:v.sizeCode,sugar:"",ice:"",toppings:display,options,detail:[v.displayName||v.sizeCode,...display].join(" · "),unitPrice:price,quantity,selected:editingItem?.selected??true};
  setCart(old=>editingItem?old.map(i=>i.id===editingItem.id?row:i):[...old,row]);setProductToEdit(null);setEditingItem(null);setToast("Đã cập nhật giỏ hàng.");
 };
 // Only a genuine server response can clear selected cart lines or open confirmation.
 const submitOrder=async(form:HTMLFormElement)=>{
  if(submitLock.current||storageError||!authReady)return;
  const data=new FormData(form),recipient={name:String(data.get("name")??"").trim(),phone:normalizePhone(String(data.get("phone")??"")),address:String(data.get("address")??"").trim()},note=String(data.get("note")??"").trim();
  if(!recipient.name||recipient.name.length>80||!recipient.phone||recipient.address.length<10||recipient.address.length>300||note.length>300){setToast("Vui lòng kiểm tra tên, số điện thoại và địa chỉ giao hàng.");return;}
  if(!selected.length){setToast("Chưa chọn món.");return;}
  submitLock.current=true;setSubmitting(true);
  let sent=false,hadPending=false;
  try{
   let previous=readPending(apiUrl);hadPending=!!previous;
   if(previous&&(previous.actorId??"")!==actorId)throw Error("Đơn trước được gửi bằng phiên khác. Cần đúng tài khoản ban đầu để thử lại.");
   const token=actorId?await auth.client.access():undefined;
   const method=previous?.paymentMethod??(paymentTestEnabled&&actorId?paymentMethod:"COD");
   if(method!=="COD"&&(!paymentTestEnabled||!actorId))throw Error("Thanh toán mô phỏng chỉ dùng khi đã xác thực và bật chế độ kiểm thử.");
   let input:OrderInput;
   if(previous){
    // Recover an ambiguous response by replaying exactly the original payload and UUID.
    input={branchId:previous.branchId,lines:previous.lines,recipient,note,paymentMethod:method,expectedTotalVnd:previous.total};
   }else{
    if(!quoteReady||!quote||!quoteState.input||!catalog.usable)throw Error("Chưa có báo giá hợp lệ. Vui lòng tính lại giỏ hàng.");
    const fresh=validateQuote(await liveApi.quote(quoteState.input,undefined,token),quoteState.input),problem=quoteProblem(fresh);
    if(problem)throw Error(problem);
    if(quoteSignature(fresh)!==quoteSignature(quote)){quoteState.refresh();throw Error("Giá đơn đã thay đổi. Vui lòng kiểm tra tổng mới rồi xác nhận lại.");}
    const lines=quoteState.input.lines.map((line,i)=>({...line,clientUnitPriceVnd:fresh.lines[i].snapshot!.unitPriceVnd}));
    input={branchId:quoteState.input.branchId,lines,recipient,note,paymentMethod:method,expectedTotalVnd:fresh.totalVnd};
   }
   previous=await preparePending(apiUrl,input,actorId);setPending(previous);sent=true;
   const server=await liveApi.createOrder(input,previous.key,token);
   const order=toOrder(server);
   // Keep backend code distinct from UUID; never derive a code from client state.
   const remaining=cart.filter(i=>!i.selected);
   writeCart(apiUrl,branchId,remaining);clearPending(apiUrl);setPending(null);setCart(remaining);setLastOrder(order);if(method!=="COD"&&server.status==="AWAITING_PAYMENT")navigate("/account/orders?order="+encodeURIComponent(server.id));else navigate("/confirmation");
  }catch(e){
   // A definitive business rejection on the FIRST send is safe to edit.
   // Ambiguous transport failures or retry failures keep the original key.
   const definite=sent&&!hadPending&&e instanceof ApiError&&[400,401,403,404,409,422,429].includes(e.status)&&e.code!=="OR_IDEMPOTENCY_CONFLICT"&&e.code!=="HTTP_ERROR"&&e.code!=="RESOURCE_NOT_FOUND";
   if(definite){clearPending(apiUrl);setPending(null);quoteState.refresh();catalog.refresh();}
   setToast(messageOf(e)+(sent&&!definite?" · Chưa xác định kết quả; thử lại đúng thông tin ban đầu.":""));
  }finally{submitLock.current=false;setSubmitting(false);}
 };
 const canCheckout=authReady&&!!selectedCount&&!storageError&&(quoteReady||!!pending)&&(!pending||(pending.actorId??"")===actorId);
 const testPayment=paymentTestEnabled&&!!actorId;
 const effectiveMethod=pending?.paymentMethod??(testPayment?paymentMethod:"COD");
 return <CatalogContext.Provider value={{products:catalog.products,branches:catalog.branches,labels:catalog.labels,live:true}}>
   <div className="app-shell">
    <div className="announcement"><Sparkles size={13}/> Trà ngon mỗi ngày · Giao hàng theo chi nhánh</div>
    <Header count={count} branch={branch} onBranch={()=>setBranchOpen(true)}/>
    <main className="page-shell">
     {(catalog.error||catalog.loading||(!catalog.branches.length&&!catalog.loading))&&<div className="branch-notice" role="status"><div><b>{catalog.error?"Không tải được dữ liệu cửa hàng":catalog.loading?"Đang tải dữ liệu cửa hàng…":"Chưa có chi nhánh đang hoạt động"}</b>{catalog.error&&<span>{catalog.error}</span>}</div><button className="btn btn-soft btn-small" onClick={catalog.refresh}>Tải lại</button></div>}
     {(auth.status==="error")&&<AuthStatus/>}
     {auth.isMemberSession&&account.livePreferences?.favoriteStatus==="error"&&<div className="branch-notice" role="alert"><div><b>Không tải được món yêu thích</b><span>{account.livePreferences.favoriteError}</span></div><button type="button" className="btn btn-soft btn-small" onClick={()=>void account.livePreferences?.refreshFavorites()}>Tải lại</button></div>}
     {storageError&&<p className="demo-warning" role="alert">{storageError}</p>}
     {pending&&<p className="demo-warning" role="alert">Có yêu cầu đặt hàng chưa xác định kết quả. Giữ nguyên giỏ, dùng đúng phiên khách hoặc tài khoản ban đầu và nhập lại đúng thông tin giao hàng đã gửi, sau đó thử lại. Không tạo đơn khác.</p>}
     {(location.pathname==="/cart"||location.pathname==="/checkout")&&selected.length>0&&!pending&&(!quoteReady)&&<div className="branch-notice" role="status"><div><b>{quoteState.loading?"Đang tính tiền từ Backend…":"Chưa có báo giá hợp lệ"}</b>{quoteState.error&&<span>{quoteState.error}</span>}</div><button className="btn btn-soft btn-small" onClick={()=>{quoteState.refresh();catalog.refresh();}}>Tính lại</button></div>}
     <Routes>
      <Route path="/" element={<HomePage branch={branch} onChooseBranch={()=>setBranchOpen(true)} onPick={openProduct}/>}/>
      <Route path="/menu" element={<MenuPage key={branch?.id??"preview"} branch={branch} onChooseBranch={()=>setBranchOpen(true)} onPick={openProduct}/>}/>
      <Route path="/cart" element={<CartPage branch={branch} onPick={openProduct} cart={displayCart} selectedCount={selectedCount} totals={totals} canCheckout={canCheckout} onToggle={id=>{if(!locked())setCart(old=>old.map(i=>i.id===id?{...i,selected:!i.selected}:i))}} onToggleAll={()=>{if(!locked())setCart(old=>{const all=old.every(i=>i.selected);return old.map(i=>({...i,selected:!all}));})}} onQuantity={(id,d)=>{if(!locked())setCart(old=>old.flatMap(i=>i.id===id?(i.quantity+d>0?[{...i,quantity:Math.min(20,i.quantity+d)}]:[]):[i]))}} onRemove={id=>{if(!locked())setCart(old=>old.filter(i=>i.id!==id))}} onEdit={item=>{if(locked())return;const p=catalog.products.find(p=>p.id===item.productId);if(p)void openProduct(p,item);else setToast("Món không còn trong menu. Hãy xóa khỏi giỏ.");}} onCheckout={()=>navigate("/checkout")} onShop={()=>navigate("/menu")}/>}/>
      <Route path="/checkout" element={<CheckoutPage branch={branch} items={priced} count={selectedCount} totals={totals} matchedMember={null} liveMember={quote?.member} liveMembershipActive={auth.isMemberSession} allowTestPayment={testPayment} paymentMethod={effectiveMethod} onPaymentMethod={v=>{if(!pending&&!submitting)setPaymentMethod(v);}} onSubmit={submitOrder} onBack={()=>navigate("/cart")} live canSubmit={canCheckout} submitting={submitting} retryPending={!!pending}/>}/>
      <Route path="/confirmation" element={<ConfirmationPage order={lastOrder} onShop={()=>navigate("/menu")} onBackToCheckout={()=>navigate("/checkout")} live/>}/>
      <Route path="/faqs" element={<FAQsPage live/>}/>
      <Route path="/login" element={<LiveLogin key="login"/>}/><Route path="/register" element={<LiveLogin key="register" registration/>}/>
      <Route path="/account" element={<LiveAccountLayout><LiveProfile key={actorId}/></LiveAccountLayout>}/>
      <Route path="/account/profile" element={<Navigate to="/account" replace/>}/>
      <Route path="/account/orders" element={<LiveAccountLayout><LiveOrders key={actorId}/></LiveAccountLayout>}/>
      <Route path="/account/addresses" element={<LiveAccountLayout><LiveAddresses key={actorId}/></LiveAccountLayout>}/>
      <Route path="/account/favorites" element={<LiveAccountLayout><LiveFavorites key={actorId+":"+(branch?.id??"")} branchId={branch?.id} products={catalog.products} onPick={openProduct}/></LiveAccountLayout>}/>
      <Route path="/account/support" element={<LiveAccountLayout><FAQsPage inAccount live/></LiveAccountLayout>}/>
      <Route path="/account/complaints" element={<LiveAccountLayout><LiveComplaints key={actorId} client={auth.client} owner={actorId} draft={auth.complaintDraft}/></LiveAccountLayout>}/>
      <Route path="/account/loyalty" element={<LiveAccountLayout><LiveLoyalty key={actorId} client={auth.client}/></LiveAccountLayout>}/>
      <Route path="/tra-cuu" element={<LiveLookup key={auth.profile?.id??""}/>}/><Route path="/orders" element={<Navigate to="/tra-cuu" replace/>}/><Route path="/track" element={<Navigate to="/tra-cuu" replace/>}/><Route path="/member-points" element={<Navigate to="/account/loyalty" replace/>}/><Route path="/membership" element={<Navigate to="/account" replace/>}/><Route path="/promotions" element={<Navigate to="/menu" replace/>}/><Route path="/complaints" element={<Navigate to="/account/complaints" replace/>}/>
      <Route path="*" element={<NotFound/>}/>
     </Routes>
    </main>
    <BottomNav count={count}/><Footer/>
    {branchOpen&&<BranchDialog current={branch} onClose={()=>setBranchOpen(false)} onChoose={chooseBranch}/>}
    {productToEdit&&<LiveProductDialog key={productToEdit.id+":"+editingItem?.id} product={productToEdit} initial={editingItem} onClose={()=>{setProductToEdit(null);setEditingItem(null)}} onAdd={addToCart}/>}
    {toast&&<div className="toast" role="status">{toast}</div>}
   </div>
 </CatalogContext.Provider>;
}
function App(){return liveMode?<LiveAuthProvider><LiveApp/></LiveAuthProvider>:<DemoApp/>;}

function Header({
  count,
  branch,
  onBranch,
}: {
  count: number;
  branch: Branch | null;
  onBranch: () => void;
}) {
  const account = useAccount();
  const branchLabel = branch?.name.replace(/^milkty\s*way\s*[–—-]?\s*/i, "") || "Chọn chi nhánh";
  return (
    <header className="site-header">
      <div className="header-inner">

        {/* Logo */}
        <Link to="/" className="brand-lockup">
          <span className="brand-mark">i</span>

          <span>
            <b>MilktyWay</b>
            <small>TEA & MOMENTS</small>
          </span>
        </Link>

        {/* Điều hướng chính */}
        <nav
          className="desktop-nav"
          aria-label="Điều hướng chính"
        >
          <NavLink to="/" end>
            Trang chủ
          </NavLink>

          <NavLink to="/menu">Menu</NavLink>

          <NavLink to="/tra-cuu">Tra cứu</NavLink>
        </nav>

        {/* Thao tác bên phải */}
        <div className="header-actions">

          <button
            className="branch-trigger"
            type="button"
            onClick={onBranch}
            title={branchLabel}
            aria-label={`Chi nhánh: ${branchLabel}`}
          >
            <MapPin size={16} />

            <span>
              {branchLabel}
            </span>

            <ChevronDown size={15} />
          </button>

          <Link
            to="/cart"
            className="header-cart"
            aria-label={`Giỏ hàng, ${count} sản phẩm`}
          >
            <ShoppingBag size={19} />


            {count > 0 && <b>{count}</b>}
          </Link>


          {/* UI FIX v2: replace text account tab and Help with one compact account icon. */}
          <NavLink to="/account" className="header-account" aria-label="Tài khoản" title={account.displayName || account.member?.name || "Tài khoản"}><UserRound size={21}/></NavLink>
        </div>
      </div>
    </header>
  );
}

function BottomNav({ count }: { count: number }) {
  const items = [
    { to: "/", label: "Trang chủ", icon: Home, end: true },
    { to: "/menu", label: "Menu", icon: Coffee },
    { to: "/cart", label: "Giỏ hàng", icon: ShoppingBag, count },
    { to: "/tra-cuu", label: "Tra cứu", icon: Search },
    { to: "/account", label: "Tài khoản", icon: UserRound },
  ]; return (
    <nav className="mobile-bottom-nav" aria-label="Điều hướng trên điện thoại">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            `mobile-nav-item${isActive ? " active" : ""}`
          }
        >
          <span className="nav-icon-wrap">
            <item.icon size={21} />
            {"count" in item && item.count! > 0 && (
              <b className="nav-count">{item.count}</b>
            )}
          </span>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function Footer() {
  return (
    <footer className="mw-footer">
      {/* Tầng 1: Social networks */}
      <div className="mw-footer-social">
        <div className="mw-footer-container mw-footer-social-inner">
          <span>Get connected with us on social networks:</span>

          <div className="mw-social-links">
            <a
              href="https://www.facebook.com/"
              target="_blank"
              rel="noreferrer"
              aria-label="Facebook"
            >
              <FaFacebookF />
            </a>

            <a
              href="https://twitter.com/"
              target="_blank"
              rel="noreferrer"
              aria-label="Twitter"
            >
              <FaTwitter />
            </a>

            <a
              href="https://google.com/"
              target="_blank"
              rel="noreferrer"
              aria-label="Google"
            >
              <FaGoogle />
            </a>

            <a
              href="https://www.instagram.com/"
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
            >
              <FaInstagram />
            </a>

            <a
              href="https://www.linkedin.com/"
              target="_blank"
              rel="noreferrer"
              aria-label="LinkedIn"
            >
              <FaLinkedinIn />
            </a>

            <a
              href="https://github.com/"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
            >
              <FaGithub />
            </a>
          </div>
        </div>
      </div>

      {/* Tầng 2: 4 cột nội dung */}
      <div className="mw-footer-main">
        <div className="mw-footer-container mw-footer-columns">
          {/* Cột 1 */}
          <section>
            <h3>COMPANY NAME</h3>

            <p>
              MilktyWay mang đến những thức uống thơm ngon, được pha chế theo sở
              thích của từng khách hàng. Chúng tôi mong muốn mỗi ly trà là một
              khoảnh khắc thư giãn và vui vẻ trong ngày.
            </p>
          </section>

          {/* Cột 2 */}
          <section>
            <h3>PRODUCTS</h3>

            <Link to="/menu">Trà sữa</Link>
            <Link to="/menu">Trà trái cây</Link>
            <Link to="/menu">Thức uống theo mùa</Link>

          </section>

          {/* Cột 3 */}
          <section>
            <h3>USEFUL LINKS</h3>

            <Link to="/tra-cuu">
              Tra cứu thông tin
            </Link>

            <Link to="/faqs">
              Help / FAQs
            </Link>

            <Link to="/complaints">
              Hỗ trợ / Khiếu nại
            </Link>
          </section>
          {/* Cột 4 */}
          <section>
            <h3>CONTACT</h3>

            <p>
              <MapPin size={14} />
              MilktyWay, TP. Hồ Chí Minh
            </p>

            <p>
              <Mail size={14} />
              support@milktyway.example
            </p>

            <p>
              <Phone size={14} />
              028 0000 0000
            </p>

            <p>
              <Printer size={14} />
              028 0000 0001
            </p>
          </section>
        </div>
      </div>

      {/* Tầng 3: Copyright */}
      <div className="mw-footer-bottom">
        © 2026 Copyright:
        <Link to="/"> MilktyWay.com</Link>
      </div>
    </footer>
  );
}

function HomePage({
  branch,
  onChooseBranch,
  onPick,
}: {
  branch: Branch | null;
  onChooseBranch: () => void;
  onPick: (product: Product) => void;
}) {
  const {products,live}=useCatalog();
  const featured=live?[...products].sort((a,b)=>Number(!!b.live?.isFeatured)-Number(!!a.live?.isFeatured)||(a.live?.featuredRank??999999)-(b.live?.featuredRank??999999)):products.filter(p=>typeof p.id==="number"&&p.id<=6);
  return (
    <>
      <section className="hero-section">
        <div className="hero-copy">
          <span className="eyebrow">
            <Sparkles size={13} /> TRÀ NGON · KHOẢNH KHẮC ĐẸP
          </span>
          <h1>
            Chậm một chút.
            <br />
            Thưởng trà,
            <br />
            <em>thêm niềm vui.</em>
          </h1>
          <p>
            Trà thơm, sữa béo và topping bạn thích. Pha theo gu riêng, giao đến
            tận nơi.
          </p>
          <div className="hero-actions">
            <Link to="/menu" className="btn btn-primary">
              Khám phá Menu <ArrowRight size={17} />
            </Link>
            <button className="btn btn-soft" onClick={onChooseBranch}>
              <MapPin size={16} />
              {branch?.name ?? "Chọn chi nhánh"}
            </button>
          </div>
          <div className="hero-footnote">
            <span>
              <BadgeCheck size={15} /> Pha theo lựa chọn
            </span>
            <span>
              <Truck size={15} /> Giao tận nơi
            </span>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-orbit">FRESHLY BREWED · MADE FOR YOU</div>
          <div className="hero-photo">
            <img
              src="https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=1000&q=90"
              alt="Ly trà sữa MilktyWay"
            />
            <span className="photo-sticker">
              YOUR DAILY
              <br />
              HAPPY CUP
            </span>
          </div>
          <div className="hero-caption">
            <b>Signature milk tea</b>
            <span>Đậm trà. Tròn vị.</span>
          </div>
        </div>
      </section>
      <section className="home-intro section-block">
        <div>
          <span className="eyebrow">CHỌN THEO TÂM TRẠNG</span>
          <h2>
            Một chút ngon lành
            <br />
            cho hôm nay.
          </h2>
        </div>
        <div className="intro-right">
          <p>
            Khám phá những hương vị quen thuộc, chọn mức đường đá và topping
            theo đúng gu của bạn.
          </p>
          <Link to="/menu" className="text-link">
            Xem Menu <ArrowRight size={16} />
          </Link>
        </div>
      </section>
      <section className="section-block product-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">MỘT NGỤM LÀ THÍCH</span>
            <h2>Món được yêu thích</h2>
          </div>
          <Link to="/menu" className="text-link">
            Xem tất cả <ArrowRight size={16} />
          </Link>
        </div>
        <div className="product-grid home-products">
          {featured
            .slice(0, 4)
            .map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                branch={branch}
                onPick={onPick}
              />
            ))}
        </div>
      </section>
    </>
  );
}

function MenuPage({
  branch,
  onChooseBranch,
  onPick,
}: {
  branch: Branch | null;
  onChooseBranch: () => void;
  onPick: (product: Product) => void;
}) {
  const {products,labels}=useCatalog();
  const [category, setCategory] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("featured");
  const filtered = useMemo(() => {
    let result = products.filter(
      (p) =>
        (category === "all" || p.category === category) &&
        `${p.name} ${p.sku}`.toLowerCase().includes(query.toLowerCase().trim()),
    );
    if (sort === "price-asc")
      result = [...result].sort((a, b) => a.price - b.price);
    if (sort === "price-desc")
      result = [...result].sort((a, b) => b.price - a.price);
    return result;
  }, [category, query, sort,products]);
  return (
    <section className="menu-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">PHA THEO GU CỦA BẠN</span>
          <h1>Hôm nay, bạn uống gì?</h1>
          <p>Chọn món yêu thích và tùy chỉnh theo khẩu vị.</p>
        </div>
        <button className="branch-pill" onClick={onChooseBranch}>
          <MapPin size={16} />
          <span>{branch?.name ?? "Chọn chi nhánh"}</span>
          <ChevronDown size={15} />
        </button>
      </div>
      {!branch && (
        <div className="branch-notice">
          <MapPin size={19} />
          <div>
            <b>Chọn chi nhánh trước khi đặt món</b>
            <span>
              Menu và tình trạng món có thể khác nhau theo cửa hàng.
            </span>
          </div>
          <button
            className="btn btn-primary btn-small"
            onClick={onChooseBranch}
          >
            Chọn chi nhánh
          </button>
        </div>
      )}
      <div className="menu-toolbar">
        <label className="search-box">
          <Search size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên món hoặc mã món..."
            aria-label="Tìm sản phẩm"
          />
          {query && (
            <button onClick={() => setQuery("")} aria-label="Xóa tìm kiếm">
              <X size={16} />
            </button>
          )}
        </label>
        <SortDropdown value={sort} onChange={setSort}/>

      </div>
      <div className="category-chips" aria-label="Danh mục sản phẩm">
        {Object.keys(labels).filter(key=>key==="all"||products.some(p=>p.category===key)).map((key) => (
          <button
            key={key}
            className={category === key ? "chip active" : "chip"}
            onClick={() => setCategory(key)}
          >
            {labels[key]}
          </button>
        ))}
      </div>
      <div className="result-count">
        {filtered.length} sản phẩm{" "}
        {category !== "all" ? `· ${labels[category]}` : ""}
      </div>
      {filtered.length ? (
        <div className="product-grid">
          {filtered.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              branch={branch}
              onPick={onPick}
            />
          ))}
        </div>
      ) : (
        <div className="empty-search">
          <Search size={28} />
          <h3>Không tìm thấy món phù hợp</h3>
          <p>Thử tên món khác hoặc xóa bộ lọc.</p>
          <button
            className="btn btn-soft"
            onClick={() => {
              setQuery("");
              setCategory("all");
            }}
          >
            Xóa bộ lọc
          </button>
        </div>
      )}
    </section>
  );
}

function ProductCard({
  product,
  branch,
  onPick,
}: {
  product: Product;
  branch: Branch | null;
  onPick: (product: Product) => void;
}) {
  const {labels,live}=useCatalog();
  const unavailable = !!branch && (live ? !menuAvailable(product,branch) : !availableAt(branch, product.id));
  return (
    <article className={`product-card${unavailable ? " unavailable" : ""}`}>
      <button
        className="product-visual"
        onClick={() => !unavailable && onPick(product)}
        disabled={unavailable}
        aria-label={`Xem ${product.name}`}
      >
        <img
          src={product.image}
          alt={product.name}
          loading="lazy"
          onError={(e) => {
            if(live&&e.currentTarget.src.endsWith("/milktyway-placeholder.svg"))return;
            e.currentTarget.src=live?"/milktyway-placeholder.svg":"https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=720&q=80";
          }}
        />
        {product.badge && (
          <span className="product-badge">{product.badge}</span>
        )}
        {unavailable && (
          <span className="unavailable-overlay">Tạm hết tại chi nhánh</span>
        )}
      </button>
      <div className="product-info">
        <span className="product-category">
          {labels[product.category]??""}
        </span>
        <button
          className="product-name"
          onClick={() => !unavailable && onPick(product)}
          disabled={unavailable}
        >
          {product.name}
        </button>
        <p className="product-description">{product.description}</p>
        <div className="product-card-bottom">
          <b>{live&&product.live?.priceFromVnd===null?"Chưa có giá":money(product.price)}</b>
          <div className="product-card-actions">
          <FavoriteButton product={product}/>
          <button
            className="add-button"
            disabled={unavailable || !branch}
            onClick={() => onPick(product)}
            aria-label={`Thêm ${product.name}`}
          >
            <Plus size={17} />
          </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function BranchDialog({
  current,
  onClose,
  onChoose,
}: {
  current: Branch | null;
  onClose: () => void;
  onChoose: (branch: Branch) => void;
}) {
  const {branches,live}=useCatalog();
  const [query, setQuery] = useState("");
  const filtered = branches.filter((b) =>
    `${b.name} ${b.area} ${b.address} ${b.phone??""} ${b.deliveryZones?.map(z=>z.name+" "+z.areaCode).join(" ")??""}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <div
      className="overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="dialog branch-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="branch-title"
      >
        <div className="dialog-header">
          <div>
            <span className="eyebrow">MilktyWay STORES</span>
            <h2 id="branch-title">Chọn chi nhánh</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Đóng">
            <X />
          </button>
        </div>
        <p className="dialog-desc">
          Chọn cửa hàng để xem Menu và tình trạng món phù hợp.
        </p>
        <label className="search-box dialog-search">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên chi nhánh, khu vực..."
          />
        </label>
        <div className="branch-list">
          {filtered.map((branch) => (
            <button
              key={branch.id}
              className={`branch-option${current?.id === branch.id ? " selected" : ""}`}
              disabled={!branch.open}
              onClick={() => onChoose(branch)}
            >
              <span className="branch-pin">
                <MapPin size={18} />
              </span>
              <span className="branch-option-copy">
                <b>{branch.name}</b>
                <small>{branch.address}</small>
                {live&&branch.phone&&<small>Điện thoại: {branch.phone}</small>}
                {live&&branch.operatingHours&&<small>Giờ hoạt động: {branch.operatingHours}</small>}
                {live&&!!branch.deliveryZones?.length&&<small>Khu vực giao hàng: {branch.deliveryZones.map(z=>z.name).join(", ")}</small>}
                <em>
                  <span className="status-dot" />{" "}
                  {branch.open ? (live?"Đang nhận đơn online":"Đang phục vụ") : (live?"Tạm ngừng nhận đơn":"Tạm đóng cửa")}
                </em>
              </span>
              {current?.id === branch.id ? (
                <BadgeCheck className="selected-check" />
              ) : (
                <ChevronRight className="branch-arrow" />
              )}
            </button>
          ))}
          {!filtered.length && (
            <div className="empty-inline">
              Không tìm thấy chi nhánh phù hợp.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ProductDialog({
  product,
  initial,
  onClose,
  onAdd,
}: {
  product: Product;
  initial: CartItem | null;
  onClose: () => void;
  onAdd: (
    product: Product,
    size: string,
    sugar: string,
    ice: string,
    toppings: string[],
    quantity: number,
  ) => void;
}) {
  const [size, setSize] = useState(initial?.size ?? "M");
  const [sugar, setSugar] = useState(initial?.sugar && SUGAR.includes(initial.sugar)?initial.sugar:(SUGAR.includes("50%")?"50%":SUGAR[0]));
  const [ice, setIce] = useState(initial?.ice && ICE.includes(initial.ice) ? initial.ice : (ICE.includes("Vừa đá")?"Vừa đá":ICE[0]));
  const [toppings, setToppings] = useState<string[]>((initial?.toppings ?? []).filter(t=>TOPPINGS.some(x=>x.name===t)));
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const price=getUnitPrice(product.price,size,toppings);
  const toggle = (value: string) =>
    setToppings((old) =>
      old.includes(value) ? old.filter((x) => x !== value) : [...old, value],
    );
  return (
    <div
      className="overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="dialog product-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-dialog-title"
      >
        <div className="dialog-header">
          <h2 id="product-dialog-title">
            {initial ? "Chỉnh sửa món" : "Tùy chỉnh món"}
          </h2>
          <button className="icon-button" onClick={onClose} aria-label="Đóng">
            <X />
          </button>
        </div>
        <div className="product-dialog-content">
          <img
            className="dialog-product-image"
            src={product.image}
            alt={product.name}
          />
          <div className="dialog-product-heading">
            <div>
              <h3>{product.name}</h3>
              <p>{product.description}</p>
            </div>
            <b>{money(price)}</b>
          </div>
          <div className="option-group">
            <div className="option-title">
              <b>Kích cỡ</b>
              <small>Chọn size phù hợp</small>
            </div>
            <div className="choice-row">
              {["M", ...(product.allowLarge ? ["L"] : [])].map((value) => (
                <button
                  key={value}
                  className={size === value ? "choice active" : "choice"}
                  onClick={() => setSize(value)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          <div className="option-group">
            <div className="option-title">
              <b>Lượng đường</b>
            </div>
            <div className="choice-row wrap">
              {SUGAR.map((value) => (
                <button
                  key={value}
                  className={sugar === value ? "choice active" : "choice"}
                  onClick={() => setSugar(value)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          <div className="option-group">
            <div className="option-title">
              <b>Lượng đá</b>
            </div>
            <div className="choice-row wrap">
              {ICE.map((value) => (
                <button
                  key={value}
                  className={ice === value ? "choice active" : "choice"}
                  onClick={() => setIce(value)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          {product.category !== "combo" && (
            <div className="option-group">
              <div className="option-title">
                <b>Topping</b>
                <small>Có thể chọn nhiều</small>
              </div>
              {/* D08: render topping list from Management snapshot. */}
              {TOPPINGS.map(t=><label className="topping-row" key={t.id}><span><b>{t.name}</b><small>+{money(t.price)}</small></span><input type="checkbox" checked={toppings.includes(t.name)} onChange={()=>toggle(t.name)}/></label>)}
            </div>
          )}
          <div className="dialog-bottom">
            <div className="quantity-control">
              <button
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Giảm số lượng"
              >
                <Minus size={16} />
              </button>
              <b>{quantity}</b>
              <button
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                aria-label="Tăng số lượng"
              >
                <Plus size={16} />
              </button>
            </div>
            <button
              className="btn btn-primary dialog-add"
              onClick={() =>
                onAdd(product, size, sugar, ice, toppings, quantity)
              }
            >
              {initial ? "Lưu thay đổi" : "Thêm vào giỏ"} ·{" "}
              {money(price * quantity)}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function QuantityControl({
  quantity,
  onChange,
}: {
  quantity: number;
  onChange: (delta: number) => void;
}) {
  return (
    <div className="quantity-control">
      <button onClick={() => onChange(-1)} aria-label="Giảm số lượng">
        <Minus size={15} />
      </button>
      <b>{quantity}</b>
      <button onClick={() => onChange(1)} aria-label="Tăng số lượng">
        <Plus size={15} />
      </button>
    </div>
  );
}

function CartItemCard({
  item,
  onToggle,
  onQuantity,
  onRemove,
  onEdit,
}: {
  item: CartItem;
  onToggle: () => void;
  onQuantity: (delta: number) => void;
  onRemove: () => void;
  onEdit: () => void;
}) {
  return (
    <article className={`cart-item-card${item.selected ? " is-selected" : ""}`}>
      <label className="cart-select">
        <input
          type="checkbox"
          checked={item.selected}
          onChange={onToggle}
          aria-label={`Chọn ${item.name}`}
        />
      </label>
      <img className="cart-item-image" src={item.image} alt={item.name} />
      <div className="cart-item-main">
        <div className="cart-item-top">
          <div>
            <h3>{item.name}</h3>
            <p>{item.detail}</p>
          </div>
          <button
            className="remove-item"
            onClick={onRemove}
            aria-label={`Xóa ${item.name}`}
          >
            <Trash2 size={16} />
          </button>
        </div>
        <button className="edit-options" onClick={onEdit}>
          Chỉnh sửa lựa chọn <ChevronRight size={14} />
        </button>
        <div className="cart-item-bottom">
          <b>{money(item.unitPrice)}</b>
          <QuantityControl quantity={item.quantity} onChange={onQuantity} />
        </div>
      </div>
    </article>
  );
}

function OrderSummary({
  totals,
  title = "Tóm tắt đơn hàng",
}: {
  totals: Totals;
  title?: string;
}) {
  const {live}=useCatalog();
  const display=(value:number)=>totals.ready===false?"—":money(value);
  return (
    <section className="summary-card">
      <h2>{title}</h2>
      <div className="summary-line">
        <span>Tạm tính</span>
        <b>{display(totals.subtotal)}</b>
      </div>
      {totals.loyalty > 0 && (
        <div className="summary-line discount">
          <span>Giảm theo hạng hội viên</span>
          <b>−{display(totals.loyalty)}</b>
        </div>
      )}
      <div className="summary-line">
        <span>Giao hàng</span>
        <b>{display(totals.shipping)}</b>
      </div>
      <div className="summary-divider" />
      <div className="summary-total">
        <span>Tổng cộng</span>
        <b>{display(totals.total)}</b>
      </div>
      <p className="summary-hint">{live?"Phí giao hàng và tổng tiền do hệ thống xác nhận.":"Miễn phí giao hàng cho đơn từ 150.000đ."}</p>
    </section>
  );
}

function CartPage(props: {
  branch: Branch | null;
  onPick: (product: Product) => void;
  cart: CartItem[];
  selectedCount: number;
  canCheckout?: boolean;
  totals: Totals;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onQuantity: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onEdit: (item: CartItem) => void;
  onCheckout: () => void;
  onShop: () => void;
}) {
  const {products,live}=useCatalog();
  const allSelected =
    props.cart.length > 0 && props.cart.every((item) => item.selected);
  const recommendations = live?products.filter(p=>p.live?.isAvailable).slice(0,4):products.filter((p) => typeof p.id==="number"&&[1, 3, 7, 101].includes(p.id));
  return (
    <section className="cart-page">
      <div className="page-kicker">
        <span className="eyebrow">YOUR BAG</span>
        <h1>Giỏ hàng</h1>
        <p>Kiểm tra món đã chọn trước khi hoàn tất đơn hàng.</p>
      </div>
      {props.cart.length === 0 ? (
        <div className="cart-empty-layout">
          <div className="empty-cart-card">
            <div className="empty-cart-art">
              <div className="empty-bag">
                <ShoppingBag size={64} />
                <span>0</span>
              </div>
              <span className="art-spark spark-one">＋</span>
              <span className="art-spark spark-two">○</span>
              <span className="art-spark spark-three">✳</span>
            </div>
            <div className="empty-cart-copy">
              <h2>Giỏ hàng đang trống</h2>
              <p>
                Bạn chưa có món nào trong giỏ. Cùng chọn một thức uống thật ngon
                nhé.
              </p>
              <button className="btn btn-primary" onClick={props.onShop}>
                Khám phá Menu <ArrowRight size={16} />
              </button>
            </div>
          </div>
          <section className="recommendation-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">MAYBE YOU'LL LOVE</span>
                <h2>Gợi ý cho bạn</h2>
              </div>
              <Link to="/menu" className="text-link">
                Xem tất cả <ChevronRight size={17} />
              </Link>
            </div>
            <div className="product-grid recommendation-grid">
              {recommendations.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  branch={props.branch}
                  onPick={props.onPick}
                />
              ))}
            </div>
            <p className="recommendation-note">
              Chọn chi nhánh và sản phẩm tại trang Menu để thêm món vào giỏ.
            </p>
          </section>
        </div>
      ) : (
        <>
          <div className="cart-branch-row">
            <span className="branch-icon">
              <MapPin size={18} />
            </span>
            <div>
              <small>Cửa hàng phục vụ</small>
              <b>
                {props.branch?.name ??
                  "Chi nhánh đã chọn"}
              </b>
            </div>
            <span className="branch-row-caption">Đơn hàng theo chi nhánh</span>
          </div>
          <div className="cart-layout">
            <div className="cart-list-column">
              <div className="cart-list-header">
                <label className="select-all">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={props.onToggleAll}
                  />{" "}
                  Chọn tất cả ({props.cart.length})
                </label>
                <span>
                  {props.cart.reduce((s, i) => s + i.quantity, 0)} sản phẩm
                </span>
              </div>
              {props.cart.map((item) => (
                <CartItemCard
                  key={item.id}
                  item={item}
                  onToggle={() => props.onToggle(item.id)}
                  onQuantity={(d) => props.onQuantity(item.id, d)}
                  onRemove={() => props.onRemove(item.id)}
                  onEdit={() => props.onEdit(item)}
                />
              ))}
            </div>
            <aside className="cart-summary-column">
              <OrderSummary totals={props.totals} />
              <button
                className="btn btn-primary checkout-cta"
                disabled={!props.selectedCount || props.canCheckout===false}
                onClick={props.onCheckout}
              >
                Tiếp tục đặt hàng ({props.selectedCount}){" "}
                <ArrowRight size={17} />
              </button>
              <p className="secure-note">
                <BadgeCheck size={14} /> Kiểm tra đơn hàng trước khi xác nhận.
              </p>
            </aside>
          </div>
          <div className="mobile-cart-footer">
            <div>
              <small>{props.selectedCount} sản phẩm đã chọn</small>
              <b>{props.totals.ready===false?"—":money(props.totals.total)}</b>
            </div>
            <button
              className="btn btn-primary"
              disabled={!props.selectedCount || props.canCheckout===false}
              onClick={props.onCheckout}
            >
              Đặt hàng <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function CheckoutPage({
  branch,
  items,
  count,
  totals,
  matchedMember,
  paymentMethod,
  onPaymentMethod,
  onSubmit,
  onBack,
  live=false,canSubmit=true,submitting=false,retryPending=false,liveMember,liveMembershipActive=false,allowTestPayment=false,
}: {
  branch: Branch | null;
  items: CartItem[];
  count: number;
  totals: Totals;
  paymentMethod: PaymentMethod;
  onPaymentMethod: (value: PaymentMethod) => void;
  matchedMember: MemberProfile | null;
  onSubmit: (form: HTMLFormElement) => void;
  onBack: () => void;
  live?:boolean;canSubmit?:boolean;submitting?:boolean;retryPending?:boolean;liveMember?:QuoteMember|null;liveMembershipActive?:boolean;allowTestPayment?:boolean;
}) {
  const account=useAccount();
  if (!items.length)
    return (
      <section className="checkout-empty">
        <ShoppingBag size={40} />
        <h1>Chưa có sản phẩm được chọn</h1>
        <p>Quay lại giỏ hàng và chọn ít nhất một món để tiếp tục.</p>
        <button className="btn btn-primary" onClick={onBack}>
          Quay lại giỏ hàng
        </button>
      </section>
    );
  return (
    <section className="checkout-page">
      <div className="page-kicker">
        <span className="eyebrow">ALMOST THERE</span>
        <h1>Hoàn tất đơn hàng</h1>
        <p>Chỉ còn vài thông tin để món ngon đến với bạn.</p>
      </div>
      <div className="checkout-layout">
        <form
          key={account.phone}
          className="checkout-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(e.currentTarget);
          }}
        >
          <section className="form-card">
            <div className="form-section-heading">
              <span>01</span>
              <div>
                <h2>Thông tin giao hàng</h2>
                <p>Thông tin để cửa hàng liên hệ và giao món.</p>
              </div>
            </div>
            {/* UI FIX v4: default, saved or manually entered delivery fields. */}
            <CheckoutDeliveryFields key={account.phone} live={live}/>
            <label>
              Ghi chú cho cửa hàng{" "}
              <span className="optional">Không bắt buộc</span>
              <textarea
                name="note"
                placeholder="Ví dụ: ít túi nilon, gọi trước khi giao..."
                maxLength={300}
              />
            </label>
          </section>
          <section className="form-card">
            <div className="form-section-heading">
              <span>02</span>
              <div>
                <h2>Hội viên, chi nhánh & thanh toán</h2>
                <p>Kiểm tra hội viên, nơi chuẩn bị và phương thức thanh toán.</p>
              </div>
            </div>
            {/* D03: no unauthenticated member lookup during checkout. */}
            {liveMember?<MemberQuoteInfo member={liveMember} loyalty={totals.loyalty}/>:matchedMember?<div className="member-checkout-result"><b>{matchedMember.name}</b><p>Hạng: {memberTierLabels[matchedMember.tier]}</p><p>Giảm theo hạng: {money(totals.loyalty)}</p></div>:<p className="checkout-guest-note">{live&&account.phone?(liveMembershipActive?"Đã xác thực hội viên. Ưu đãi sẽ được kiểm tra khi tính tiền.":"Số điện thoại đã xác thực. Bạn có thể đăng ký hội viên để nhận ưu đãi."):"Đặt hàng không cần tài khoản."} {!retryPending&&!(live&&liveMembershipActive)&&<Link to={live&&account.phone?"/register?returnTo=%2Fcheckout":"/login?returnTo=%2Fcheckout"}>{live&&account.phone?"Đăng ký hội viên":"Đăng nhập để dùng hồ sơ hội viên"}</Link>}</p>}
            <div className="checkout-branch">
              <MapPin size={19} />
              <div>
                <b>{branch?.name ?? "Chưa chọn chi nhánh"}</b>
                <small>{branch?.address}</small>
              </div>
            </div>
            <div className="payment-method-list">
              <label className="payment-option">
                <input
                  type="radio"
                  name="paymentMethod"
                  disabled={retryPending||submitting}
                  checked={paymentMethod === "COD"}
                  onChange={() => onPaymentMethod("COD")}
                />
                <span>
                  <b>Thanh toán khi nhận hàng (COD)</b>
                  <small>Thanh toán trực tiếp khi nhận đồ uống.</small>
                </span>
                <CreditCard size={21} />
              </label>

              {(!live||allowTestPayment)&&<>
              <label className="payment-option">
                <input
                  type="radio"
                  name="paymentMethod"
                  disabled={retryPending||submitting}
                  checked={paymentMethod === "MOMO"}
                  onChange={() => onPaymentMethod("MOMO")}
                />
                <span>
                  <b>{live?"MoMo (kiểm thử)":"Ví MoMo"}</b>
                  <small>Thanh toán mô phỏng, chưa kết nối MoMo thật.</small>
                </span>
              </label>

              <label className="payment-option">
                <input
                  type="radio"
                  name="paymentMethod"
                  disabled={retryPending||submitting}
                  checked={paymentMethod === "BANK_TRANSFER"}
                  onChange={() => onPaymentMethod("BANK_TRANSFER")}
                />
                <span>
                  <b>{live?"Chuyển khoản (kiểm thử)":"Chuyển khoản ngân hàng"}</b>
                  <small>{live?"Cổng mô phỏng Backend, không chuyển tiền thật.":"Hiển thị thông tin chuyển khoản mẫu."}</small>
                </span>
              </label>
              </>}
            </div>
            <div className="demo-warning">{live?(paymentMethod==="COD"?"Đơn hàng COD sẽ được gửi đến cửa hàng sau khi bạn xác nhận.":"Đơn trả trước kiểm thử sẽ được ghi nhận trên Backend; không chuyển tiền thật."):"Đây là bản frontend demo. Đơn hàng chỉ được lưu trên trình duyệt, chưa gửi đến cửa hàng."}</div>
          </section>
          <button className="btn btn-primary submit-order" type="submit" disabled={!canSubmit||submitting}>
            {submitting?"Đang gửi đơn…":retryPending?"Thử lại yêu cầu đặt hàng":`Xác nhận đơn hàng · ${totals.ready===false?"—":money(totals.total)}`} <ArrowRight size={17} />
          </button>
        </form>
        <aside className="checkout-aside">
          <div className="checkout-items-card">
            <h2>
              Đơn hàng của bạn <span>{count} món</span>
            </h2>
            {items.map((item) => (
              <div className="checkout-mini-item" key={item.id}>
                <img src={item.image} alt="" />
                <div>
                  <b>{item.name}</b>
                  <small>
                    {item.detail} · SL {item.quantity}
                  </small>
                </div>
                <strong>{money(item.unitPrice * item.quantity)}</strong>
              </div>
            ))}
          </div>
          <OrderSummary totals={totals} />
        </aside>
      </div>
    </section>
  );
}

function ConfirmationPage({
  order,
  onShop,
  onBackToCheckout,
  live=false,
}: {
  order: Order | null;
  onShop: () => void;
  onBackToCheckout: () => void;
  live?:boolean;
}) {
  if (!order) {
    return (
      <section className="checkout-empty">
        <PackageCheck size={42} />
        <h1>Chưa có đơn hàng trong phiên này</h1>
        <p>Chọn món để bắt đầu một đơn hàng mới.</p>
        <button className="btn btn-primary" onClick={onShop}>
          Khám phá Menu
        </button>
      </section>
    );
  }

  const needsOnlinePayment =
    order.paymentMethod === "MOMO" || order.paymentMethod === "BANK_TRANSFER";

  if (needsOnlinePayment && order.paymentStatus !== "PAID") {
    return (
      <section className="checkout-empty">
        <h1 className="payment-failed-title">Thanh toán chưa thành công</h1>

        <p>Bạn cần hoàn tất thanh toán trước khi xem hóa đơn.</p>

        {order.paymentStatus === "FAILED" && (
          <p className="payment-failed-description">
            Giao dịch đã thất bại hoặc bị hủy.
          </p>
        )}

        <button className="btn btn-primary" onClick={onBackToCheckout}>
          Thử lại / Chọn phương thức khác
        </button>
      </section>
    );
  }

  const serverStatusLabels:Record<string,string>={PENDING_CONFIRMATION:"Chờ cửa hàng xác nhận",CONFIRMED:"Đã xác nhận",PREPARING:"Đang pha chế",READY:"Đã pha chế xong",DELIVERING:"Đang giao",COMPLETED:"Hoàn thành",CANCELLED:"Đã hủy",AWAITING_PAYMENT:"Chờ thanh toán"};
  const serverPaymentLabels:Record<string,string>={UNPAID:"Chưa thanh toán",PAID:"Đã thanh toán",VOIDED:"Đã hủy khoản thu",PARTIALLY_REFUNDED:"Đã hoàn tiền một phần",REFUNDED:"Đã hoàn tiền"};

  return (
    <section className="confirmation-page">
      <div className="success-mark">
        <Check size={33} />
      </div>

      <span className="eyebrow">THANK YOU FOR CHOOSING MilktyWay</span>
      <h1>
        {live&&order.status==="CANCELLED"?"Đơn hàng đã bị hủy":order.paymentMethod === "COD"
          ? "Đặt hàng thành công!"
          : "Thanh toán thành công!"}
      </h1>

      <p className="confirmation-lead">
        {live?"Đơn hàng được hệ thống ghi nhận. Hãy lưu mã đơn để cửa hàng hỗ trợ.":"Thông tin đơn hàng đã được lưu trong trình duyệt hiện tại."}
      </p>

      <div className="order-code">
        <small>Mã đơn hàng</small>
        <b>{order.code??order.id}</b>
        <span>{order.createdAt}</span>
      </div>

      <div className="confirmation-card">
        <div className="confirmation-row">
          <span>Người nhận</span>
          <b>{order.name}</b>
        </div>

        <div className="confirmation-row">
          <span>Số điện thoại</span>
          <b>{order.phone}</b>
        </div>

        <div className="confirmation-row">
          <span>Địa chỉ</span>
          <b>{order.address}</b>
        </div>

        <div className="confirmation-row">
          <span>Chi nhánh</span>
          <b>{order.branchName}</b>
        </div>

        <div className="confirmation-row">
          <span>Phương thức thanh toán</span>
          <b>{order.payment}</b>
        </div>

        <div className="confirmation-row">
          <span>Trạng thái thanh toán</span>
          <b>{live&&order.backendPaymentStatus?serverPaymentLabels[order.backendPaymentStatus]??order.backendPaymentStatus:paymentLabels[order.paymentStatus]}</b>
        </div>

        <div className="summary-divider" />

        <h3>Chi tiết sản phẩm</h3>

        {order.items.map((item) => (
          <div className="confirmation-item" key={item.id}>
            <span>
              {item.quantity} × {item.name}
              <small>{item.detail}</small>
            </span>
            <b>{money(item.unitPrice * item.quantity)}</b>
          </div>
        ))}

        <div className="summary-divider" />

        <div className="confirmation-row">
          <span>Tạm tính</span>
          <b>{money(order.subtotal)}</b>
        </div>

        <div className="confirmation-row">
          <span>Tổng giảm trừ</span>
          <b>−{money(order.discount)}</b>
        </div>

        <div className="confirmation-row">
          <span>Giao hàng</span>
          <b>{money(order.shipping)}</b>
        </div>

        <div className="summary-total">
          <span>Tổng thanh toán</span>
          <b>{money(order.total)}</b>
        </div>

        <p className="demo-warning">
          {live?"Đơn hàng đã được ghi nhận trên Backend; trạng thái hiện tại: "+(serverStatusLabels[order.backendStatus??order.status]??order.status):"Đơn hàng và thanh toán chỉ được mô phỏng trên trình duyệt."}
        </p>
      </div>

      <div className="confirmation-actions">
        {live&&<Link className="btn btn-soft" to="/tra-cuu">Tra cứu đơn hàng</Link>}
        <button className="btn btn-primary" onClick={onShop}>
          Tiếp tục khám phá <ArrowRight size={16} />
        </button>
      </div>
    </section>
  );
}

function NotFound() {
  return (
    <section className="checkout-empty">
      <h1>Không tìm thấy trang</h1>
      <Link to="/" className="btn btn-primary">
        Về trang chủ
      </Link>
    </section>
  );
}

export default App;
