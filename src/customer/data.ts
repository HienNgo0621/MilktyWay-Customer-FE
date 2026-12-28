// D06–D08: catalog and membership policy from Management snapshot.
import type {MenuProduct, Menu, Selection, ApiDeliveryZone} from './services/liveApi';
import {management,tierFromPoints,tierProgress} from './services/policy';
export type Category = "milk-tea" | "fruit-tea" | "seasonal" | "combo";
export type Product = {
  id: number | string;
  sku: string;
  name: string;
  price: number;
  category: string;
  image: string;
  description: string;
  stock: number | null;
  live?: MenuProduct;
  liveGroups?: Menu["optionGroups"];
  badge?: string;
  allowLarge?: boolean;
};
export type Branch = {
  id: string;
  name: string;
  area: string;
  address: string;
  open: boolean;
  unavailable: (number | string)[];
  phone?: string;
  operatingHours?: string;
  deliveryZones?: ApiDeliveryZone[];
};
export type CartItem = {
  id: string;
  productId: number | string;
  variantId?: string;
  options?: Selection[];
  sku?: string; // D08: stable cross-system identifier
  name: string;
  image: string;
  detail: string;
  size: string;
  sugar: string;
  ice: string;
  toppings: string[];
  unitPrice: number;
  quantity: number;
  selected: boolean;
};
export type Customer = { name: string; phone: string; email?: string };
export type OrderStatus =
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "DELIVERING"
  | "COMPLETED"
  | "CANCEL_REQUESTED"
  | "CANCELLED";

export type PaymentMethod = "COD" | "MOMO" | "BANK_TRANSFER";

export type PaymentStatus =
  | "UNPAID"
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "REFUND_PENDING"
  | "REFUNDED";

export type OrderStatusLog = {
  status: OrderStatus;
  at: string;
  note: string;
};

export type OrderActionRequest = {
  id: string;
  type: "CHANGE" | "CANCEL";
  reason: string;
  createdAt: string;
  requestStatus: "PENDING" | "APPROVED" | "REJECTED";
};

export type OrderComplaint = {
  id: string;
  category: string;
  description: string;
  createdAt: string;
  complaintStatus: "OPEN" | "PROCESSING" | "RESOLVED";
};

export type MemberTier = "BRONZE" | "SILVER" | "GOLD" | "VIP";

export type MemberPointTransaction = {
  id: string;
  createdAt: string;

  // EARN: cộng điểm
  // REDEEM: sử dụng điểm
  // ADJUST: điều chỉnh điểm
  type: "EARN" | "REDEEM" | "ADJUST";

  // Điểm cộng là số dương, điểm trừ là số âm.
  points: number;

  description: string;
  orderId?: string;
};

export type MemberProfile = {
  id: string;
  name: string;
  phone: string;
  email: string;
  points: number;
  tier: MemberTier;
  joinedAt: string;
  // UI FIX v3: optional registration metadata; old persisted profiles remain compatible.
  registrationAddress?: string;
  consentAt?: string;

  pointHistory?: MemberPointTransaction[];
};

export type Order = {
  id: string;
  code?: string;
  backendStatus?: string;
  backendPaymentStatus?: string;
  createdAt: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  branchName: string;
  branchId?: string; // D09: canonical CNxx ID for new orders
  customerId?: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  payment: string;
  memberPhone?: string;
  pointsUsed?: number;

  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  statusHistory: OrderStatusLog[];
  actionRequests: OrderActionRequest[];
  complaints: OrderComplaint[];
};

export const legacyProducts: Product[] = [
  {
    id: 1,
    sku: "TS01",
    name: "Trà sữa trân châu",
    price: 39000,
    category: "milk-tea",
    image:
      "https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=720&q=85",
    description: "Trà đậm vị kết hợp sữa tươi béo nhẹ và trân châu dai mềm.",
    stock: 45,
    badge: "Bán chạy",
    allowLarge: true,
  },
  {
    id: 2,
    sku: "TS02",
    name: "Trà sữa ô long",
    price: 39000,
    category: "milk-tea",
    image:
      "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=720&q=85",
    description: "Hương ô long rang thơm dịu, hậu vị thanh.",
    stock: 35,
  },
  {
    id: 3,
    sku: "TS03",
    name: "Trà sữa matcha",
    price: 45000,
    category: "milk-tea",
    image:
      "https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=720&q=85",
    description: "Matcha thơm dịu, cân bằng cùng sữa.",
    stock: 30,
    badge: "Được yêu thích",
  },
  {
    id: 4,
    sku: "TS04",
    name: "Trà sữa khoai môn",
    price: 42000,
    category: "milk-tea",
    image:
      "https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=720&q=85",
    description: "Vị khoai môn bùi béo, ngọt dịu.",
    stock: 28,
  },
  {
    id: 5,
    sku: "TS05",
    name: "Trà sữa chocolate",
    price: 42000,
    category: "milk-tea",
    image:
      "https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=720&q=85",
    description: "Chocolate thơm đậm, dành cho tín đồ vị cacao.",
    stock: 32,
  },
  {
    id: 6,
    sku: "TS06",
    name: "Trà sữa đường đen",
    price: 45000,
    category: "milk-tea",
    image:
      "https://images.unsplash.com/photo-1525385133512-2f3bdd039054?auto=format&fit=crop&w=720&q=85",
    description: "Đường đen caramel thơm cùng sữa tươi.",
    stock: 25,
  },
  {
    id: 7,
    sku: "TT01",
    name: "Trà đào",
    price: 35000,
    category: "fruit-tea",
    image:
      "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=720&q=85",
    description: "Trà thanh mát với hương đào dịu nhẹ.",
    stock: 40,
    badge: "Tươi mát",
  },
  {
    id: 8,
    sku: "TT02",
    name: "Trà vải",
    price: 35000,
    category: "fruit-tea",
    image:
      "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=720&q=85",
    description: "Vị vải ngọt thanh và hương trà nhẹ.",
    stock: 36,
  },
  {
    id: 9,
    sku: "TT03",
    name: "Trà chanh dây",
    price: 35000,
    category: "fruit-tea",
    image:
      "https://images.unsplash.com/photo-1513558161293-cfaf765edfd4?auto=format&fit=crop&w=720&q=85",
    description: "Chua ngọt tự nhiên, sảng khoái.",
    stock: 30,
  },
  {
    id: 10,
    sku: "TT04",
    name: "Trà xoài",
    price: 39000,
    category: "fruit-tea",
    image:
      "https://images.unsplash.com/photo-1546173159-315724a31696?auto=format&fit=crop&w=720&q=85",
    description: "Xoài thơm ngọt kết hợp trà thanh.",
    stock: 24,
  },
  {
    id: 11,
    sku: "MM01",
    name: "Trà dâu hibiscus",
    price: 42000,
    category: "seasonal",
    image:
      "https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&w=720&q=85",
    description: "Hibiscus chua nhẹ cùng vị dâu.",
    stock: 18,
    badge: "Theo mùa",
  },
  {
    id: 12,
    sku: "MM02",
    name: "Trà sen nhãn",
    price: 45000,
    category: "seasonal",
    image:
      "https://images.unsplash.com/photo-1547595628-c61a29f496f0?auto=format&fit=crop&w=720&q=85",
    description: "Hương sen thanh tao kết hợp nhãn.",
    stock: 20,
  },
  {
    id: 101,
    sku: "CB01",
    name: "Combo đôi · 2 trà sữa M",
    price: 69000,
    category: "combo",
    image:
      "https://images.unsplash.com/photo-1525385133512-2f3bdd039054?auto=format&fit=crop&w=720&q=85",
    description: "Hai ly trà sữa cho một cuộc hẹn.",
    stock: 20,
    badge: "Tiết kiệm",
  },
  {
    id: 102,
    sku: "CB02",
    name: "Combo tươi mát · 2 trà đào M",
    price: 62000,
    category: "combo",
    image:
      "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=720&q=85",
    description: "Hai ly trà đào mát lạnh.",
    stock: 20,
  },
];

// D08: Use Management SKU and prices. Retain original visual assets, never invent combos.
export const products: Product[] = management.products.map(p => {
  const old = legacyProducts.find(x => x.sku === p.sku);
  return {...p,category:p.category as Category,image:old?.image ?? '/milktyway-placeholder.svg',description:old?.description ?? p.name,badge:old?.badge,allowLarge:true};
});
// D07: status of source seed is active; this is not live opening/stock information.
export const branches: Branch[] = management.branches.map(([id,name,area,address]) => ({id:String(id),name:'MilktyWay – '+name,area:String(area),address:String(address)+', TP. Hồ Chí Minh',open:true,unavailable:products.filter(p=>(p.stock ?? 0)<=0).map(p=>p.id)}));
export const categoryLabels: Record<Category | "all", string> = {
  all: "Tất cả",
  "milk-tea": "Trà sữa",
  "fruit-tea": "Trà trái cây",
  seasonal: "Theo mùa",
  combo: "Combo",
};
export const money = (value: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value);
export const availableAt = (branch: Branch | null, productId: number | string) => !!branch?.open && products.some(p=>p.id===productId && (p.stock ?? 0)>0) && !branch.unavailable.includes(productId);

export const demoMembers: MemberProfile[] = [
  {
    id: "MEMBER-DEMO-001",
    name: "Khách hàng demo",
    phone: "0900000001",
    email: "demo@milktyway.test",
    points: 1250,
    tier: "GOLD",
    joinedAt: "2026-01-01",
    pointHistory: [
      {
        id: "PTS-001",
        createdAt: "2026-09-01T10:00:00+07:00",
        type: "EARN",
        points: 500,
        description: "Tích điểm từ các đơn hàng tháng 8",
      },
      {
        id: "PTS-002",
        createdAt: "2026-09-15T14:00:00+07:00",
        type: "EARN",
        points: 500,
        description: "Thưởng hội viên",
      },
      {
        id: "PTS-003",
        createdAt: "2026-10-01T09:00:00+07:00",
        type: "EARN",
        points: 300,
        description: "Tích điểm từ đơn hàng",
      },
      {
        id: "PTS-004",
        createdAt: "2026-10-10T16:00:00+07:00",
        type: "REDEEM",
        points: -50,
        description: "Điểm thưởng hết hạn",
      },
    ],
  },
  {
    id: "MEMBER-DEMO-002",
    name: "Nguyễn Minh Anh",
    phone: "0900000002",
    email: "minhanh@milktyway.test",
    points: 180,
    tier: "SILVER",
    joinedAt: "2026-04-12",
    pointHistory: [
      {
        id: "PTS-SILVER-001",
        createdAt: "2026-10-12T10:30:00+07:00",
        type: "EARN",
        points: 80,
        description: "Tích điểm từ đơn hàng",
      },
      {
        id: "PTS-SILVER-002",
        createdAt: "2026-10-29T14:15:00+07:00",
        type: "EARN",
        points: 120,
        description: "Tích điểm từ đơn hàng",
      },
      {
        id: "PTS-SILVER-003",
        createdAt: "2026-11-03T16:00:00+07:00",
        type: "REDEEM",
        points: -20,
        description: "Điểm thưởng hết hạn",
      },
    ],
  },
];

export const memberTierLabels: Record<MemberTier, string> = {
  BRONZE: "Thành viên",
  SILVER: "Bạc",
  GOLD: "Vàng",
  VIP: "VIP",
};

// =====================================================
// MEMBER TIER PROGRESSION
// Quy tắc xếp hạng theo tổng điểm tích lũy.
// =====================================================

export type RankedMemberTier = MemberTier;

export type MemberTierProgress = {
  currentTier: RankedMemberTier;
  nextTier: RankedMemberTier | null;
  pointsNeeded: number;
  targetPoints: number;
  progressPercent: number;
  isMaxTier: boolean;
};

// Xác định hạng hiện tại từ tổng điểm.
export function getMemberTierFromPoints(points:number): RankedMemberTier { return tierFromPoints(points); }

export function getMemberTierProgress(points:number): MemberTierProgress { return tierProgress(points); }
