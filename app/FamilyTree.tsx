'use client';

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  getNodesBounds,
  getViewportForBounds,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from 'dagre';
import { toPng } from 'html-to-image';
import {
  User,
  Calendar,
  MapPin,
  X,
  Plus,
  Trash2,
  Loader2,
  Pencil,
  Heart,
  Search,
  Download,
  ScrollText,
  Lock,
  Unlock,
  Users
} from 'lucide-react';
import { supabase } from '../lib/supabase';

type CustomField = {
  label: string;
  value: string;
};

// Kiểu dữ liệu khớp với bảng `members` trên Supabase
type MemberRow = {
  id: string;
  full_name: string;
  gender: 'male' | 'female';
  generation: number;
  birth_year: string;
  death_year?: string | null;
  lunar_death?: string | null;
  role?: string | null;
  location?: string | null;
  parent_id?: string | null;
  spouse_name?: string | null;
  spouse_birth_year?: string | null;
  spouse_death_year?: string | null;
  spouse_lunar_death?: string | null;
  custom_fields?: CustomField[] | null;
  relation_type?: 'biological' | 'adopted' | 'step' | null;
  spouse_status?: 'married' | 'divorced' | 'widowed' | null;
};

export type MemberData = {
  fullName: string;
  gender: 'male' | 'female';
  generation: number;
  birthYear: string;
  deathYear?: string;
  lunarDeath?: string;
  role?: string;
  location?: string;
  parentId?: string | null;
  spouseName?: string;
  spouseBirthYear?: string;
  spouseDeathYear?: string;
  spouseLunarDeath?: string;
  customFields?: CustomField[];
  relationType?: 'biological' | 'adopted' | 'step';
  spouseStatus?: 'married' | 'divorced' | 'widowed';
};

type MemorialItem = {
  key: string;
  node: Node<MemberData>;
  name: string;
  subtitle: string;
  lunarDate: string;
  yearsText: string;
  isSpouse: boolean;
  sortValue: number;
};

const NODE_WIDTH = 240;
const NODE_HEIGHT = 128;

// Hỗ trợ tách ngày/tháng dạng dd/mm để sắp xếp danh sách giỗ theo tháng trong năm
function parseLunarSortValue(text?: string): number {
  if (!text) return 9999;
  const match = text.match(/(\d{1,2})\s*[\/\-]\s*(\d{1,2})/);
  if (!match) return 9999;
  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  if (month < 1 || month > 12 || day < 1 || day > 30) return 9999;
  return month * 100 + day;
}

function getLayoutedElements(nodes: Node<MemberData>[], edges: Edge[]) {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({ rankdir: 'TB', nodesep: 50, ranksep: 80 });

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  });
  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  return {
    nodes: nodes.map((node) => {
      const pos = dagreGraph.node(node.id);
      return {
        ...node,
        position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 },
      };
    }),
    edges,
  };
}

function MemberNode({ data }: { data: MemberData }) {
  const isMale = data.gender === 'male';
  return (
    <div
      className={`w-60 rounded-xl border-2 bg-white p-3 shadow-md transition-all hover:shadow-lg ${
        isMale ? 'border-blue-500' : 'border-pink-400'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-slate-400" />
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            isMale ? 'bg-blue-100 text-blue-600' : 'bg-pink-100 text-pink-600'
          }`}
        >
          <User size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold text-slate-800">{data.fullName}</div>
          <p className="text-xs font-medium text-slate-500">
            Đời thứ {data.generation} {data.role ? `• ${data.role}` : ''}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {data.birthYear} - {data.deathYear ? data.deathYear : 'Hiện tại'}
          </p>
        </div>
        {data.relationType === 'adopted' && (
          <span className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
            Con nuôi
          </span>
        )}
        {data.relationType === 'step' && (
          <span className="mt-0.5 inline-block rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-medium text-purple-800">
            Con riêng
          </span>
        )}
      </div>

      {data.spouseName && (
        <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
          <Heart
            size={12}
            className={`shrink-0 ${
              data.spouseStatus === 'divorced' ? 'text-slate-400' : 'text-rose-500'
            }`}
          />
          <span
            className={`truncate font-medium ${
              data.spouseStatus === 'divorced'
                ? 'text-slate-400 line-through'
                : 'text-slate-700'
            }`}
          >
            {data.spouseName}
          </span>
          {data.spouseStatus === 'divorced' && (
            <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-500">
              Đã ly dị
            </span>
          )}
          {data.spouseStatus !== 'divorced' && data.spouseBirthYear && (
            <span className="shrink-0 text-slate-400">({data.spouseBirthYear})</span>
          )}
        </div>
      )}

      <Handle type="source" position={Position.Bottom} className="!bg-slate-400" />
    </div>
  );
}

const nodeTypes = { member: MemberNode };

type KinshipResult = {
  ancestorId: string;
  ancestorName: string;
  distA: number;
  distB: number;
  aCallsB: string;
  bCallsA: string;
  summary: string;
  pathNodeIds: string[];
  pathEdgeIds: string[];
};

type KinshipPerson = {
  id: string;        // VD: "uuid" (thành viên chính) hoặc "uuid::spouse" (vợ/chồng)
  node: Node<MemberData>;
  name: string;
  gender: 'male' | 'female';
  isSpouse: boolean;
  label: string;     // Nhãn hiển thị trong danh sách chọn
};

// So sánh ai vai trên / lớn tuổi hơn giữa 2 người cùng nhánh hoặc cùng đời
function isOlderOrSenior(a: Node<MemberData>, b: Node<MemberData>): boolean {
  const yearA = parseInt(a.data.birthYear, 10);
  const yearB = parseInt(b.data.birthYear, 10);
  if (!isNaN(yearA) && !isNaN(yearB) && yearA !== yearB) {
    return yearA < yearB;
  }
  return a.data.generation < b.data.generation;
}

// Hàm dựng danh sách tất cả các nhân vật có thể tra cứu (cả dâu/rể)
function buildKinshipPeople(nodes: Node<MemberData>[]): KinshipPerson[] {
  const list: KinshipPerson[] = [];
  nodes.forEach((node) => {
    const d = node.data;
    list.push({
      id: node.id,
      node,
      name: d.fullName,
      gender: d.gender,
      isSpouse: false,
      label: `${d.fullName} (Đời ${d.generation})`,
    });

    if (d.spouseName) {
      const spouseGender: 'male' | 'female' = d.gender === 'male' ? 'female' : 'male';
      const roleText = spouseGender === 'female' ? 'Vợ' : 'Chồng';
      list.push({
        id: `${node.id}::spouse`,
        node,
        name: d.spouseName,
        gender: spouseGender,
        isSpouse: true,
        label: `${d.spouseName} (${roleText} của ${d.fullName} - Đời ${d.generation})`,
      });
    }
  });
  return list;
}

// Tìm tổ tiên chung gần nhất (LCA) và suy ra cách xưng hô 2 chiều
function getKinshipRelation(
  nodeA: Node<MemberData>,
  nodeB: Node<MemberData>,
  allNodes: Node<MemberData>[]
): KinshipResult | null {
  if (nodeA.id === nodeB.id) return null;

  const nodeMap = new Map(allNodes.map((n) => [n.id, n]));

  // Lưu đường dẫn tổ tiên của A: id -> khoảng cách (số đời ngược lên)
  const ancestorsA = new Map<string, number>();
  let curr: Node<MemberData> | undefined = nodeA;
  let dist = 0;
  while (curr) {
    ancestorsA.set(curr.id, dist);
    if (!curr.data.parentId) break;
    curr = nodeMap.get(curr.data.parentId);
    dist++;
  }

  // Duyệt ngược từ B để tìm điểm giao đầu tiên với A
  curr = nodeB;
  let distB = 0;
  let lca: Node<MemberData> | undefined;
  let distA = -1;

  while (curr) {
    if (ancestorsA.has(curr.id)) {
      lca = curr;
      distA = ancestorsA.get(curr.id)!;
      break;
    }
    if (!curr.data.parentId) break;
    curr = nodeMap.get(curr.data.parentId);
    distB++;
  }

  if (!lca) return null;

  const pathA = getPathUpToAncestor(nodeA, lca.id, nodeMap);
  const pathB = getPathUpToAncestor(nodeB, lca.id, nodeMap);
  const pathNodeIds = Array.from(new Set([...pathA.pathNodes, ...pathB.pathNodes]));
  const pathEdgeIds = Array.from(new Set([...pathA.pathEdges, ...pathB.pathEdges]));

  // Hàm phụ lấy cặp xưng hô từ góc nhìn: "younger" (vai dưới) gọi "senior" (vai trên)
  const pairLabel = (
    dSenior: number,
    dJunior: number,
    seniorNode: Node<MemberData>,
    juniorNode: Node<MemberData>,
    branchSenior?: Node<MemberData>,
    branchJunior?: Node<MemberData>
  ): { juniorCallsSenior: string; seniorCallsJunior: string; summary: string } => {
    const diff = dJunior - dSenior;
    const isSeniorMale = seniorNode.data.gender === 'male';

    // 1. Trực hệ (cùng 1 đường thẳng tổ tiên - con cháu)
    if (dSenior === 0) {
      if (diff === 1) {
        return {
          juniorCallsSenior: isSeniorMale ? 'Bố / Ba' : 'Mẹ / Má',
          seniorCallsJunior: 'Con',
          summary: 'Quan hệ trực hệ (Bố/Mẹ - Con)',
        };
      }
      if (diff === 2) {
        return {
          juniorCallsSenior: isSeniorMale ? 'Ông nội' : 'Bà nội',
          seniorCallsJunior: 'Cháu',
          summary: 'Quan hệ trực hệ (Ông/Bà - Cháu)',
        };
      }
      if (diff === 3) {
        return {
          juniorCallsSenior: isSeniorMale ? 'Cụ ông' : 'Cụ bà',
          seniorCallsJunior: 'Chắt',
          summary: 'Quan hệ trực hệ (Cụ - Chắt)',
        };
      }
      return {
        juniorCallsSenior: isSeniorMale ? 'Kỵ / Tổ ông' : 'Kỵ / Tổ bà',
        seniorCallsJunior: 'Chút / Hậu duệ',
        summary: `Cách nhau ${diff} đời trực hệ`,
      };
    }

    // 2. Ngang đời (cùng khoảng cách tới tổ tiên chung)
    if (diff === 0) {
      const seniorIsOlder = isOlderOrSenior(seniorNode, juniorNode);
      const isRuot = dSenior === 1;
      const suffix = isRuot ? 'ruột' : `họ (cùng tổ ${dSenior} đời)`;

      if (seniorIsOlder) {
        return {
          juniorCallsSenior: seniorNode.data.gender === 'male' ? 'Anh' : 'Chị',
          seniorCallsJunior: 'Em',
          summary: `Anh/Chị - Em ${suffix}`,
        };
      }
      return {
        juniorCallsSenior: 'Em',
        seniorCallsJunior: juniorNode.data.gender === 'male' ? 'Anh' : 'Chị',
        summary: `Anh/Chị - Em ${suffix}`,
      };
    }

    // 3. Lệch 1 đời (Bác/Chú/Cô - Cháu)
    if (diff === 1) {
      const branchOlder =
        branchSenior && branchJunior ? isOlderOrSenior(branchSenior, branchJunior) : false;

      if (dSenior === 1) {
        // Anh chị em ruột của bố/mẹ
        if (isSeniorMale) {
          return {
            juniorCallsSenior: branchOlder ? 'Bác (trai)' : 'Chú',
            seniorCallsJunior: 'Cháu',
            summary: branchOlder ? 'Bác - Cháu ruột' : 'Chú - Cháu ruột',
          };
        }
        return {
          juniorCallsSenior: branchOlder ? 'Bác (gái)' : 'Cô',
          seniorCallsJunior: 'Cháu',
          summary: branchOlder ? 'Bác - Cháu ruột' : 'Cô - Cháu ruột',
        };
      }

      // Bác/chú/cô họ
      if (isSeniorMale) {
        return {
          juniorCallsSenior: branchOlder ? 'Bác họ' : 'Chú họ',
          seniorCallsJunior: 'Cháu họ',
          summary: 'Chú/Bác họ - Cháu họ',
        };
      }
      return {
        juniorCallsSenior: branchOlder ? 'Bác gái họ' : 'Cô họ',
        seniorCallsJunior: 'Cháu họ',
        summary: 'Cô/Bác họ - Cháu họ',
      };
    }

    // 4. Lệch 2 đời (Ông chú/Bà cô - Cháu)
    if (diff === 2) {
      return {
        juniorCallsSenior: isSeniorMale ? 'Ông (chú/bác)' : 'Bà (cô/bác)',
        seniorCallsJunior: 'Cháu',
        summary: 'Vai trên cách 2 đời (Ông/Bà họ - Cháu)',
      };
    }

    // 5. Lệch 3 đời trở lên
    return {
      juniorCallsSenior: isSeniorMale ? 'Cụ ông (họ)' : 'Cụ bà (họ)',
      seniorCallsJunior: 'Chắt',
      summary: `Lệch ${diff} đời trong họ`,
    };
  };

  // Tìm tổ tiên ở ngay dưới LCA (nhánh con của LCA) để so thứ bậc bác/chú
  const getBranchUnderLca = (node: Node<MemberData>, targetLcaId: string) => {
    let currNode: Node<MemberData> | undefined = node;
    while (currNode && currNode.data.parentId && currNode.data.parentId !== targetLcaId) {
      currNode = nodeMap.get(currNode.data.parentId);
    }
    return currNode;
  };

  const branchA = distA > 0 ? getBranchUnderLca(nodeA, lca.id) : undefined;
  const branchB = distB > 0 ? getBranchUnderLca(nodeB, lca.id) : undefined;

  if (distA <= distB) {
    // A vai trên (hoặc ngang đời với B)
    const res = pairLabel(distA, distB, nodeA, nodeB, branchA, branchB);
    return {
      ancestorName: lca.data.fullName,
      distA,
      distB,
      aCallsB: res.seniorCallsJunior,
      bCallsA: res.juniorCallsSenior,
      summary: res.summary,
      ancestorId: lca.id, 
      pathNodeIds, 
      pathEdgeIds
    };
  } else {
    // B vai trên A
    const res = pairLabel(distB, distA, nodeB, nodeA, branchB, branchA);
    return {
      ancestorName: lca.data.fullName,
      distA,
      distB,
      aCallsB: res.juniorCallsSenior,
      bCallsA: res.seniorCallsJunior,
      summary: res.summary,
      ancestorId: lca.id, 
      pathNodeIds, 
      pathEdgeIds
    };
  }
}

// Chuyển đổi cách gọi khi "caller" gọi "target" (phân biệt rõ bên chồng / bên vợ)
function adaptTitleForSpouse(
  baseTitle: string,
  targetIsSpouse: boolean,
  targetGender: 'male' | 'female',
  callerIsSpouse: boolean,
  callerGender: 'male' | 'female'
): string {
  // 1. Trường hợp caller là dâu/rể, gọi người trong họ (bên chồng hoặc bên vợ)
  if (!targetIsSpouse && callerIsSpouse) {
    // caller là nữ => con dâu => bên chồng; caller là nam => con rể => bên vợ
    const side = callerGender === 'female' ? 'chồng' : 'vợ';

    if (baseTitle === 'Bố / Ba') return `Bố ${side}`;
    if (baseTitle === 'Mẹ / Má') return `Mẹ ${side}`;
    if (baseTitle === 'Ông nội') return `Ông ${side}`;
    if (baseTitle === 'Bà nội') return `Bà ${side}`;
    if (baseTitle === 'Cụ ông') return `Cụ ông (${side})`;
    if (baseTitle === 'Cụ bà') return `Cụ bà (${side})`;
    return baseTitle;
  }

  // 2. Trường hợp target là dâu/rể (người ngoài lấy vào họ)
  if (targetIsSpouse) {
    const isFemale = targetGender === 'female';
    if (baseTitle === 'Con') return isFemale ? 'Con dâu' : 'Con rể';
    if (baseTitle === 'Cháu') return isFemale ? 'Cháu dâu' : 'Cháu rể';
    if (baseTitle === 'Cháu họ') return isFemale ? 'Cháu dâu (họ)' : 'Cháu rể (họ)';
    if (baseTitle === 'Chắt') return isFemale ? 'Chắt dâu' : 'Chắt rể';
    if (baseTitle === 'Anh') return 'Anh rể';
    if (baseTitle === 'Chị') return 'Chị dâu';
    if (baseTitle === 'Em') return isFemale ? 'Em dâu' : 'Em rể';
    if (baseTitle === 'Bác (trai)' || baseTitle === 'Bác họ') return 'Bác trai (dượng/rể)';
    if (baseTitle === 'Bác (gái)' || baseTitle === 'Bác gái họ') return 'Bác gái (dâu)';
    if (baseTitle === 'Chú' || baseTitle === 'Chú họ') return isFemale ? 'Thím' : 'Chú';
    if (baseTitle === 'Cô' || baseTitle === 'Cô họ') return isFemale ? 'Cô' : 'Chú / Dượng';
  }

  return baseTitle;
}

// Hàm mở rộng nhận vào 2 đối tượng KinshipPerson (hỗ trợ cả dâu/rể)
function getExtendedKinship(
  personA: KinshipPerson,
  personB: KinshipPerson,
  allNodes: Node<MemberData>[]
): KinshipResult | null {
  // Trường hợp 1: Hai vợ chồng của cùng 1 thẻ thành viên
  if (personA.node.id === personB.node.id && personA.isSpouse !== personB.isSpouse) {
    return {
      ancestorId: personA.node.id,       // <-- Thêm dòng này
      ancestorName: personA.node.data.fullName,
      distA: 0,
      distB: 0,
      aCallsB: personB.gender === 'male' ? 'Chồng / Anh' : 'Vợ / Em',
      bCallsA: personA.gender === 'male' ? 'Chồng / Anh' : 'Vợ / Em',
      summary: 'Quan hệ Vợ - Chồng',
      pathNodeIds: [personA.node.id],    // <-- Thêm dòng này
      pathEdgeIds: [],                   // <-- Thêm dòng này
    };
  }

  // Tính quan hệ gốc theo 2 node chính trên cây
  const base = getKinshipRelation(personA.node, personB.node, allNodes);
  if (!base) return null;

  // Tinh chỉnh lại cách gọi khi có dâu/rể
  const aCallsB = adaptTitleForSpouse(
    base.aCallsB,
    personB.isSpouse,
    personB.gender,
    personA.isSpouse,
    personA.gender // <--- thêm giới tính của A (người gọi)
  );
  const bCallsA = adaptTitleForSpouse(
    base.bCallsA,
    personA.isSpouse,
    personA.gender,
    personB.isSpouse,
    personB.gender // <--- thêm giới tính của B (người gọi)
  );

  // Ghi chú rõ nếu có người là dâu/rể
  let summary = base.summary;
  if (personA.isSpouse || personB.isSpouse) {
    summary = `${base.summary} (tính theo vai vế vợ/chồng)`;
  }

  return {
    ...base,
    aCallsB,
    bCallsA,
    summary,
  };
}

function getPathUpToAncestor(
  startNode: Node<MemberData>,
  lcaId: string,
  nodeMap: Map<string, Node<MemberData>>
) {
  const pathNodes: string[] = [];
  const pathEdges: string[] = [];
  let curr: Node<MemberData> | undefined = startNode;

  while (curr) {
    pathNodes.push(curr.id);
    if (curr.id === lcaId) break;
    const parentId = curr.data.parentId;
    if (!parentId) break;
    pathEdges.push(`e${parentId}-${curr.id}`);
    curr = nodeMap.get(parentId);
  }
  return { pathNodes, pathEdges };
}

function FamilyTreeContent() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<MemberData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Tìm kiếm nhanh & modal ngày giỗ
  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showMemorialModal, setShowMemorialModal] = useState(false);

  // Quyền Admin (mặc định là false - chỉ xem)
  const [isAdmin, setIsAdmin] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');

  const { setCenter, getNodes, fitView } = useReactFlow(); // bổ sung fitView

  const [mode, setMode] = useState<'view' | 'add' | 'edit'>('view');

  const [newName, setNewName] = useState('');
  const [newGender, setNewGender] = useState<'male' | 'female'>('male');
  const [newBirthYear, setNewBirthYear] = useState('');
  const [newLocation, setNewLocation] = useState('');

  const [editForm, setEditForm] = useState({
    fullName: '',
    gender: 'male' as 'male' | 'female',
    birthYear: '',
    deathYear: '',
    lunarDeath: '',
    role: '',
    location: '',
    spouseName: '',
    spouseBirthYear: '',
    spouseDeathYear: '',
    spouseLunarDeath: '',
    customFields: [] as CustomField[],
    relationType: 'biological' as 'biological' | 'adopted' | 'step',
    spouseStatus: 'married' as 'married' | 'divorced' | 'widowed',
  });

  // Modal tra cứu quan hệ & cách xưng hô giữa 2 thành viên
  const [showKinshipModal, setShowKinshipModal] = useState(false);
  const [personAId, setPersonAId] = useState('');
  const [personBId, setPersonBId] = useState('');

  const [newRelationType, setNewRelationType] = useState<'biological' | 'adopted' | 'step'>('biological');

  const kinshipPeople = useMemo(() => buildKinshipPeople(nodes), [nodes]);

  const kinshipResult = useMemo(() => {
    const pA = kinshipPeople.find((p) => p.id === personAId);
    const pB = kinshipPeople.find((p) => p.id === personBId);
    if (!pA || !pB) return null;
    return getExtendedKinship(pA, pB, nodes);
  }, [personAId, personBId, kinshipPeople, nodes]);

  // State lưu đường dẫn đang được tô sáng trên sơ đồ
  const [highlightIds, setHighlightIds] = useState<{
    nodes: string[];
    edges: string[];
    ancestorId: string;
  } | null>(null);

  // Tự động gắn cờ highlight & làm mờ các nhánh khác khi đang tra cứu
  const displayNodes = useMemo(() => {
    if (!highlightIds) return nodes;
    const activeSet = new Set(highlightIds.nodes);
    return nodes.map((n) => ({
      ...n,
      style: {
        ...n.style,
        opacity: activeSet.has(n.id) ? 1 : 0.25,
        transition: 'opacity 0.3s ease',
        boxShadow:
          n.id === highlightIds.ancestorId
            ? '0 0 0 4px rgba(245, 158, 11, 0.7)'
            : activeSet.has(n.id)
            ? '0 0 0 3px rgba(59, 130, 246, 0.6)'
            : undefined,
        borderRadius: '12px',
      },
    }));
  }, [nodes, highlightIds]);

  const displayEdges = useMemo(() => {
    if (!highlightIds) return edges;
    const activeSet = new Set(highlightIds.edges);
    return edges.map((e) => {
      const isHighlighted = activeSet.has(e.id);
      return {
        ...e,
        animated: isHighlighted,
        style: {
          ...e.style,
          stroke: isHighlighted ? '#f59e0b' : '#cbd5e1',
          strokeWidth: isHighlighted ? 4 : 1.5,
          opacity: isHighlighted ? 1 : 0.3,
        },
      };
    });
  }, [edges, highlightIds]);

  // Giữ trạng thái Admin khi tải lại trang trong cùng tab trình duyệt
  useEffect(() => {
    if (sessionStorage.getItem('gia_pha_admin') === 'true') {
      setIsAdmin(true);
    }
  }, []);

  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const adminPassword = process.env.NEXT_PUBLIC_ADMIN_PASSWORD || 'admin123';
    if (passwordInput === adminPassword) {
      setIsAdmin(true);
      sessionStorage.setItem('gia_pha_admin', 'true');
      setShowLoginModal(false);
      setPasswordInput('');
      setLoginError('');
    } else {
      setLoginError('Mật khẩu chưa đúng, vui lòng thử lại.');
    }
  };

  const handleAdminLogout = () => {
    setIsAdmin(false);
    sessionStorage.removeItem('gia_pha_admin');
    setMode('view');
  };

  const selectedNode = nodes.find((n) => n.id === selectedId) || null;

  // Tổng hợp danh sách ngày giỗ âm lịch của cả thành viên và vợ/chồng
  const memorialList = useMemo<MemorialItem[]>(() => {
    const items: MemorialItem[] = [];

    nodes.forEach((node) => {
      const d = node.data;

      // Thành viên chính đã khuất hoặc có ghi ngày giỗ âm lịch
      if (d.lunarDeath || d.deathYear) {
        items.push({
          key: `${node.id}-main`,
          node,
          name: d.fullName,
          subtitle: `Đời thứ ${d.generation}${d.role ? ` • ${d.role}` : ''}`,
          lunarDate: d.lunarDeath || 'Chưa ghi ngày âm lịch',
          yearsText: `${d.birthYear || '?'} - ${d.deathYear || '?'}`,
          isSpouse: false,
          sortValue: parseLunarSortValue(d.lunarDeath),
        });
      }

      // Vợ / Chồng đã khuất hoặc có ghi ngày giỗ âm lịch
      if (d.spouseName && (d.spouseLunarDeath || d.spouseDeathYear)) {
        const relationLabel = d.gender === 'male' ? 'Vợ' : 'Chồng';
        items.push({
          key: `${node.id}-spouse`,
          node,
          name: d.spouseName,
          subtitle: `${relationLabel} của ${d.fullName} (Đời ${d.generation})`,
          lunarDate: d.spouseLunarDeath || 'Chưa ghi ngày âm lịch',
          yearsText: `${d.spouseBirthYear || '?'} - ${d.spouseDeathYear || '?'}`,
          isSpouse: true,
          sortValue: parseLunarSortValue(d.spouseLunarDeath),
        });
      }
    });

    return items.sort((a, b) => a.sortValue - b.sortValue);
  }, [nodes]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return nodes.filter(
      (n) =>
        n.data.fullName.toLowerCase().includes(q) ||
        (n.data.spouseName && n.data.spouseName.toLowerCase().includes(q))
    );
  }, [searchQuery, nodes]);

  const focusOnNode = useCallback(
    (node: Node<MemberData>) => {
      const x = node.position.x + NODE_WIDTH / 2;
      const y = node.position.y + NODE_HEIGHT / 2;
      setCenter(x, y, { zoom: 1.2, duration: 800 });
      setSelectedId(node.id);
      setMode('view');
      setSearchQuery('');
      setShowSuggestions(false);
      setShowMemorialModal(false);
    },
    [setCenter]
  );

  const handleExportPng = async () => {
    const allNodes = getNodes();
    if (allNodes.length === 0) return;

    const viewportEl = document.querySelector('.react-flow__viewport') as HTMLElement | null;
    if (!viewportEl) return;

    setExporting(true);
    try {
      const nodesBounds = getNodesBounds(allNodes);
      const padding = 80;
      const imageWidth = Math.max(1200, Math.ceil(nodesBounds.width + padding * 2));
      const imageHeight = Math.max(800, Math.ceil(nodesBounds.height + padding * 2));

      const viewport = getViewportForBounds(
        nodesBounds,
        imageWidth,
        imageHeight,
        0.5,
        2,
        0.1
      );

      const dataUrl = await toPng(viewportEl, {
        backgroundColor: '#f8fafc',
        width: imageWidth,
        height: imageHeight,
        pixelRatio: 2,
        style: {
          width: `${imageWidth}px`,
          height: `${imageHeight}px`,
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        },
      });

      const link = document.createElement('a');
      link.download = `cay-gia-pha-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error('Lỗi xuất ảnh:', err);
      alert('Không thể xuất ảnh. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  };

  const fetchTree = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('members')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Lỗi tải dữ liệu:', error);
      alert('Không thể kết nối Supabase: ' + error.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as MemberRow[];
    const loadedNodes: Node<MemberData>[] = rows.map((row) => ({
      id: row.id,
      type: 'member',
      position: { x: 0, y: 0 },
      data: {
        fullName: row.full_name,
        gender: row.gender,
        generation: row.generation,
        birthYear: row.birth_year,
        deathYear: row.death_year || undefined,
        lunarDeath: row.lunar_death || undefined,
        role: row.role || undefined,
        location: row.location || undefined,
        parentId: row.parent_id,
        spouseName: row.spouse_name || undefined,
        spouseBirthYear: row.spouse_birth_year || undefined,
        spouseDeathYear: row.spouse_death_year || undefined,
        spouseLunarDeath: row.spouse_lunar_death || undefined,
        customFields: Array.isArray(row.custom_fields) ? row.custom_fields : [],
        relationType: row.relation_type || 'biological',
        spouseStatus: row.spouse_status || 'married',
      },
    }));

    const loadedEdges: Edge[] = rows
      .filter((row) => row.parent_id)
      .map((row) => {
        const isAdoptedOrStep =
          row.relation_type === 'adopted' || row.relation_type === 'step';
        return {
          id: `e${row.parent_id}-${row.id}`,
          source: row.parent_id!,
          target: row.id,
          type: 'smoothstep',
          label:
            row.relation_type === 'adopted'
              ? 'Con nuôi'
              : row.relation_type === 'step'
              ? 'Con riêng'
              : undefined,
          style: {
            stroke: isAdoptedOrStep ? '#f59e0b' : '#64748b',
            strokeWidth: 2,
            strokeDasharray: isAdoptedOrStep ? '5,5' : undefined,
          },
          labelStyle: { fontSize: 10, fill: '#b45309', fontWeight: 600 },
        };
      });

    if (loadedNodes.length > 0) {
      const layouted = getLayoutedElements(loadedNodes, loadedEdges);
      setNodes(layouted.nodes);
      setEdges(layouted.edges);
    } else {
      setNodes([]);
      setEdges([]);
    }
    setLoading(false);
  }, [setNodes, setEdges]);

  useEffect(() => {
    fetchTree();
  }, [fetchTree]);

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node<MemberData>) => {
    setSelectedId(node.id);
    setMode('view');
  }, []);

  const openEditMode = () => {
    if (!selectedNode) return;
    const d = selectedNode.data;
    setEditForm({
      fullName: d.fullName,
      gender: d.gender,
      birthYear: d.birthYear || '',
      deathYear: d.deathYear || '',
      lunarDeath: d.lunarDeath || '',
      role: d.role || '',
      location: d.location || '',
      spouseName: d.spouseName || '',
      spouseBirthYear: d.spouseBirthYear || '',
      spouseDeathYear: d.spouseDeathYear || '',
      spouseLunarDeath: d.spouseLunarDeath || '',
      customFields: d.customFields ? [...d.customFields] : [],
      relationType: d.relationType || 'biological',
      spouseStatus: d.spouseStatus || 'married',
    });
    setMode('edit');
  };

  const handleUpdateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNode || !editForm.fullName.trim()) return;

    setSaving(true);
    const { error } = await supabase
      .from('members')
      .update({
        full_name: editForm.fullName.trim(),
        gender: editForm.gender,
        birth_year: editForm.birthYear || '?',
        death_year: editForm.deathYear || null,
        lunar_death: editForm.lunarDeath || null,
        role: editForm.role || null,
        location: editForm.location || null,
        spouse_name: editForm.spouseName.trim() || null,
        spouse_birth_year: editForm.spouseBirthYear || null,
        spouse_death_year: editForm.spouseDeathYear || null,
        spouse_lunar_death: editForm.spouseLunarDeath || null,
        custom_fields: editForm.customFields.filter(
          (item) => item.label.trim() !== '' && item.value.trim() !== ''
        ),
        relation_type: editForm.relationType,
        spouse_status: editForm.spouseStatus,
      })
      .eq('id', selectedNode.id);

    if (error) {
      alert('Lỗi khi cập nhật: ' + error.message);
    } else {
      setMode('view');
      await fetchTree();
    }
    setSaving(false);
  };

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNode || !newName.trim()) return;

    setSaving(true);
    const { error } = await supabase.from('members').insert({
      full_name: newName.trim(),
      gender: newGender,
      generation: selectedNode.data.generation + 1,
      birth_year: newBirthYear || '?',
      location: newLocation || null,
      parent_id: selectedNode.id,
      relation_type: newRelationType,
    });

    if (error) {
      alert('Lỗi khi lưu: ' + error.message);
    } else {
      setNewName('');
      setNewBirthYear('');
      setNewLocation('');
      setMode('view');
      await fetchTree();
    }
    setSaving(false);
    setNewRelationType('biological');
  };

  const handleDeleteNode = async () => {
    if (!selectedNode) return;
    if (!selectedNode.data.parentId) {
      alert('Không thể xóa Thủy tổ (gốc cây)!');
      return;
    }
    if (!confirm(`Bạn có chắc muốn xóa ${selectedNode.data.fullName}?`)) return;

    setSaving(true);
    const { error } = await supabase.from('members').delete().eq('id', selectedNode.id);
    if (error) {
      alert('Lỗi khi xóa: ' + error.message);
    } else {
      setSelectedId(null);
      await fetchTree();
    }
    setSaving(false);
  };

  return (
    <div className="relative h-screen w-full bg-slate-50">
      {/* Thanh công cụ góc trên bên trái */}
      <div className="absolute top-3 right-3 left-3 z-20 flex flex-col gap-2 md:top-4 md:right-auto md:left-4 md:flex-row md:flex-wrap md:items-center md:gap-2.5">
        {/* Hàng 1: Tiêu đề + các nút icon nhanh trên mobile */}
        <div className="flex items-center justify-between gap-2 md:justify-start">
          <div className="rounded-xl bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur md:px-4 md:py-2">
            <h1 className="text-sm font-bold text-slate-800 md:text-base">
              Cây Gia Phả Họ Nguyễn
            </h1>
            <p className="text-[11px] text-slate-500 md:text-xs">
              {loading ? 'Đang tải...' : `${nodes.length} thành viên`}
            </p>
          </div>

          {/* Nhóm nút thao tác nhanh (chỉ hiện chữ từ màn hình md trở lên) */}
          <div className="flex items-center gap-1.5 md:order-3 md:gap-2">
            <button
              onClick={() => setShowMemorialModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-sm font-medium text-amber-800 shadow-sm hover:bg-amber-100 md:px-3.5 md:py-2.5"
              title="Danh sách ngày giỗ âm lịch"
            >
              <ScrollText size={16} />
              <span className="text-xs font-semibold md:text-sm md:font-medium">
                <span className="hidden md:inline">Ngày giỗ </span>({memorialList.length})
              </span>
            </button>

            <button
              onClick={() => setShowKinshipModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-2 text-sm font-medium text-blue-700 shadow-sm hover:bg-blue-100 md:px-3.5 md:py-2.5"
              title="Tra cứu vai vế & cách xưng hô giữa 2 người"
            >
              <Users size={16} />
              <span className="hidden md:inline">Xưng hô</span>
            </button>

            <button
              onClick={handleExportPng}
              disabled={exporting || nodes.length === 0}
              className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-2.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-slate-900 disabled:opacity-50 md:px-3.5 md:py-2.5"
              title="Xuất ảnh PNG"
            >
              {exporting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Download size={16} />
              )}
              <span className="hidden md:inline">
                {exporting ? 'Đang xuất...' : 'Xuất ảnh PNG'}
              </span>
            </button>

            {isAdmin ? (
              <button
                onClick={handleAdminLogout}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-sm font-medium text-emerald-800 shadow-sm hover:bg-emerald-100 md:px-3.5 md:py-2.5"
                title="Bấm để khóa chế độ chỉnh sửa"
              >
                <Unlock size={16} />
                <span className="hidden md:inline">Admin</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  setLoginError('');
                  setPasswordInput('');
                  setShowLoginModal(true);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-100 md:px-3.5 md:py-2.5"
                title="Mở khóa Quản trị"
              >
                <Lock size={16} />
                <span className="hidden md:inline">Quản trị</span>
              </button>
            )}
          </div>
        </div>
        {/* Hàng 2 trên mobile: Ô tìm kiếm trải rộng dễ gõ */}
        <div className="relative md:order-2">
          <div className="flex items-center rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur focus-within:border-blue-500">
            <Search size={16} className="mr-2 shrink-0 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm tên thành viên / vợ chồng..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none md:w-56"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="ml-1 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {showSuggestions && searchQuery.trim() !== '' && (
            <div className="absolute top-12 left-0 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg md:w-72">
              {searchResults.length > 0 ? (
                <ul className="max-h-56 overflow-y-auto py-1">
                  {searchResults.map((node) => (
                    <li key={node.id}>
                      <button
                        onClick={() => focusOnNode(node)}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-blue-50"
                      >
                        <div>
                          <div className="font-semibold text-slate-800">{node.data.fullName}</div>
                          {node.data.spouseName && (
                            <div className="text-xs text-rose-600">
                              Vợ/Chồng: {node.data.spouseName}
                            </div>
                          )}
                        </div>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                          Đời {node.data.generation}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3 py-3 text-center text-xs text-slate-500">
                  Không tìm thấy thành viên nào
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {loading && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/60 backdrop-blur-sm">
          <Loader2 className="animate-spin text-blue-600" size={32} />
        </div>
      )}

      {/* Modal tổng hợp ngày giỗ âm lịch */}
      {showMemorialModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-800">
                  Danh sách ngày giỗ âm lịch trong họ
                </h2>
                <p className="text-xs text-slate-500">
                  Bao gồm các cụ đã khuất và vợ/chồng • Bấm vào tên để định vị trên cây
                </p>
              </div>
              <button
                onClick={() => setShowMemorialModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto p-6">
              {memorialList.length === 0 ? (
                <div className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-500">
                  Chưa có dữ liệu năm mất hoặc ngày giỗ âm lịch nào.
                  <br />
                  Hãy bấm vào một thành viên → chọn <strong>Sửa</strong> để cập nhật.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {memorialList.map((item) => (
                    <button
                      key={item.key}
                      onClick={() => focusOnNode(item.node)}
                      className="flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition-all hover:border-amber-300 hover:bg-amber-50/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold text-slate-800">
                            {item.name}
                          </span>
                          {item.isSpouse && (
                            <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                              Vợ/Chồng
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.subtitle} • ({item.yearsText})
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="flex items-center justify-end gap-1.5 text-sm font-semibold text-amber-700">
                          <Calendar size={14} />
                          <span>{item.lunarDate}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal tra cứu quan hệ & cách xưng hô giữa 2 thành viên */}
      {showKinshipModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-800">Tra cứu cách xưng hô</h2>
                <p className="text-xs text-slate-500">
                  Chọn 2 thành viên để tính vai vế theo tổ tiên chung gần nhất
                </p>
              </div>
              <button
                onClick={() => setShowKinshipModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Người thứ nhất (A)
                </label>
                <select
                  value={personAId}
                  onChange={(e) => setPersonAId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">-- Chọn thành viên A --</option>
                  {kinshipPeople.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Người thứ hai (B)
                </label>
                <select
                  value={personBId}
                  onChange={(e) => setPersonBId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">-- Chọn thành viên B --</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.data.fullName} (Đời {n.data.generation})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Hiển thị kết quả xưng hô 2 chiều */}
            {personAId && personBId && (
              <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-sm">
                {personAId === personBId ? (
                  <p className="text-center text-slate-600">Vui lòng chọn 2 người khác nhau.</p>
                ) : kinshipResult ? (
                  <div className="space-y-2">
                    <p className="text-center text-xs font-semibold tracking-wide text-blue-700 uppercase">
                      {kinshipResult.summary}
                    </p>
                    <p className="text-center text-xs text-slate-500">
                      Tổ tiên chung gần nhất: <strong>{kinshipResult.ancestorName}</strong>
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2 pt-2">
                      <div className="rounded-lg bg-white p-2.5 text-center shadow-xs">
                        <p className="text-[11px] text-slate-500">A gọi B là</p>
                        <p className="mt-0.5 font-bold text-slate-800">{kinshipResult.aCallsB}</p>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 text-center shadow-xs">
                        <p className="text-[11px] text-slate-500">B gọi A là</p>
                        <p className="mt-0.5 font-bold text-slate-800">{kinshipResult.bCallsA}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHighlightIds({
                          nodes: kinshipResult.pathNodeIds,
                          edges: kinshipResult.pathEdgeIds,
                          ancestorId: kinshipResult.ancestorId,
                        });
                        setShowKinshipModal(false);
                        setTimeout(() => {
                          fitView({
                            nodes: kinshipResult.pathNodeIds.map((id) => ({ id })),
                            padding: 0.3,
                            duration: 800,
                          });
                        }, 150);
                      }}
                      className="mt-3 w-full rounded-lg bg-amber-500 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-600"
                    >
                      Tô sáng đường nối trên sơ đồ
                    </button>
                  </div>
                ) : (
                  <p className="text-center text-slate-600">
                    Chưa tìm thấy mối liên kết tổ tiên chung giữa 2 thành viên này.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {highlightIds && (
        <div className="absolute bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 shadow-lg">
          <span>Đang tô sáng đường nối về tổ tiên chung</span>
          <button
            onClick={() => setHighlightIds(null)}
            className="rounded-full bg-amber-200 px-2.5 py-0.5 font-semibold text-amber-950 hover:bg-amber-300"
          >
            Tắt
          </button>
        </div>
      )}

      {/* Modal đăng nhập Admin */}
      {showLoginModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAdminLogin}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-800">Mở khóa Quản trị</h2>
              <button
                type="button"
                onClick={() => setShowLoginModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Nhập mật khẩu Admin để hiện các nút Thêm con, Sửa và Xóa thành viên.
            </p>
            <input
              type="password"
              placeholder="Nhập mật khẩu Admin..."
              autoFocus
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              className="mt-4 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            />
            {loginError && (
              <p className="mt-2 text-xs font-medium text-red-600">{loginError}</p>
            )}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowLoginModal(false)}
                className="w-1/3 rounded-xl border border-slate-300 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="w-2/3 rounded-xl bg-slate-800 py-2 text-sm font-medium text-white hover:bg-slate-900"
              >
                Mở khóa
              </button>
            </div>
          </form>
        </div>
      )}

      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onPaneClick={() => setShowSuggestions(false)}
        nodeTypes={nodeTypes}
        fitView
      >
        <Background color="#cbd5e1" gap={20} />
        <Controls className="!bottom-4 !left-3 md:!bottom-4 md:!left-4" />
        <MiniMap
          className="hidden sm:block"
          nodeColor={(n) => (n.data?.gender === 'male' ? '#3b82f6' : '#f472b6')}
        />
      </ReactFlow>

      {/* Bảng chi tiết / Thêm con / Chỉnh sửa bên phải */}
      {selectedNode && (
        <div className="fixed inset-x-0 bottom-0 z-30 max-h-[68vh] w-full overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-5 shadow-2xl md:absolute md:inset-x-auto md:top-4 md:right-4 md:bottom-auto md:z-20 md:max-h-[calc(100vh-2rem)] md:w-80 md:rounded-2xl md:border">
          <div className="flex items-start justify-between">
            <div>
              <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                Đời thứ {selectedNode.data.generation}
              </span>
              <h2 className="mt-2 text-xl font-bold text-slate-800">
                {selectedNode.data.fullName}
              </h2>
              {selectedNode.data.role && (
                <p className="text-sm text-slate-500">{selectedNode.data.role}</p>
              )}
            </div>
            <button
              onClick={() => setSelectedId(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X size={20} />
            </button>
          </div>

          {mode === 'view' && (
            <>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    selectedNode.data.gender === 'male'
                      ? 'bg-blue-50 text-blue-700'
                      : 'bg-pink-50 text-pink-700'
                  }`}
                >
                  {selectedNode.data.gender === 'male' ? 'Nam' : 'Nữ'}
                </span>
                {selectedNode.data.relationType === 'adopted' && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                    Con nuôi
                  </span>
                )}
                {selectedNode.data.relationType === 'step' && (
                  <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-medium text-purple-800">
                    Con riêng
                  </span>
                )}
              </div>

              <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
                <div className="flex items-center gap-2">
                  <Calendar size={16} className="shrink-0 text-slate-400" />
                  <span>Năm sinh: {selectedNode.data.birthYear || 'Chưa rõ'}</span>
                </div>

                {(selectedNode.data.deathYear || selectedNode.data.lunarDeath) && (
                  <div className="flex items-center gap-2">
                    <Calendar size={16} className="shrink-0 text-amber-500" />
                    <span>
                      Mất: {selectedNode.data.deathYear || '?'}
                      {selectedNode.data.lunarDeath
                        ? ` (Giỗ: ${selectedNode.data.lunarDeath})`
                        : ''}
                    </span>
                  </div>
                )}

                {selectedNode.data.location && (
                  <div className="flex items-center gap-2">
                    <MapPin size={16} className="shrink-0 text-slate-400" />
                    <span>Nơi ở: {selectedNode.data.location}</span>
                  </div>
                )}

                {/* Thông tin Vợ / Chồng + Tình trạng hôn nhân */}
                {selectedNode.data.spouseName && (
                  <div
                    className={`mt-3 rounded-xl p-3 text-xs text-slate-700 ${
                      selectedNode.data.spouseStatus === 'divorced'
                        ? 'bg-slate-100'
                        : 'bg-rose-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`flex items-center gap-1.5 font-semibold ${
                          selectedNode.data.spouseStatus === 'divorced'
                            ? 'text-slate-600'
                            : 'text-rose-700'
                        }`}
                      >
                        <Heart size={13} className="shrink-0" />
                        <span>
                          {selectedNode.data.gender === 'male' ? 'Vợ' : 'Chồng'}:{' '}
                          <span
                            className={
                              selectedNode.data.spouseStatus === 'divorced'
                                ? 'line-through'
                                : ''
                            }
                          >
                            {selectedNode.data.spouseName}
                          </span>
                        </span>
                      </div>

                      {selectedNode.data.spouseStatus === 'divorced' && (
                        <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          Đã ly dị
                        </span>
                      )}
                      {selectedNode.data.spouseStatus === 'widowed' && (
                        <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          Đã mất / Góa
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-slate-600">
                      Sinh: {selectedNode.data.spouseBirthYear || '?'}
                      {selectedNode.data.spouseDeathYear
                        ? ` • Mất: ${selectedNode.data.spouseDeathYear}`
                        : ''}
                    </p>
                    {selectedNode.data.spouseLunarDeath && (
                      <p className="mt-0.5 text-slate-500">
                        Giỗ: {selectedNode.data.spouseLunarDeath}
                      </p>
                    )}
                  </div>
                )}

                {/* Thông tin tùy chỉnh (customFields) */}
                {selectedNode.data.customFields &&
                  selectedNode.data.customFields.length > 0 && (
                    <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                      <p className="font-semibold text-slate-700">Thông tin thêm</p>
                      {selectedNode.data.customFields.map((field, idx) => (
                        <div key={idx} className="flex justify-between gap-2 text-slate-600">
                          <span className="font-medium text-slate-500">{field.label}:</span>
                          <span className="text-right text-slate-800">{field.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
              </div>

              <div className="mt-5 flex gap-2">
                {isAdmin ? (
                <div className="mt-5 flex gap-2">
                  <button
                    disabled={saving}
                    onClick={() => setMode('add')}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Plus size={15} /> Thêm con
                  </button>
                  <button
                    disabled={saving}
                    onClick={openEditMode}
                    className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Pencil size={14} /> Sửa
                  </button>
                  <button
                    disabled={saving}
                    onClick={handleDeleteNode}
                    className="flex items-center justify-center rounded-lg border border-red-200 px-2.5 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                    title="Xóa thành viên"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ) : (
                <p className="mt-5 border-t border-slate-100 pt-3 text-center text-xs text-slate-400">
                  Chế độ chỉ xem • Bấm &quot;Quản trị&quot; để chỉnh sửa
                </p>
              )}
              </div>
            </>
          )}

          {mode === 'add' && (
            <form onSubmit={handleAddChild} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-700">
                Thêm con cho {selectedNode.data.fullName}
              </p>
              <input
                type="text"
                placeholder="Họ và tên *"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              <div className="flex gap-2">
                <select
                  value={newGender}
                  onChange={(e) => setNewGender(e.target.value as 'male' | 'female')}
                  className="w-1/2 rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="male">Nam</option>
                  <option value="female">Nữ</option>
                </select>
                <input
                  type="text"
                  placeholder="Năm sinh"
                  value={newBirthYear}
                  onChange={(e) => setNewBirthYear(e.target.value)}
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <input
                type="text"
                placeholder="Nơi ở / Quê quán"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              {/* <select
                value={newRelationType}
                onChange={(e) =>
                  setNewRelationType(e.target.value as 'biological' | 'adopted' | 'step')
                }
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="biological">Quan hệ: Con ruột</option>
                <option value="adopted">Quan hệ: Con nuôi</option>
                <option value="step">Quan hệ: Con riêng</option>
              </select> */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="w-1/3 rounded-lg border border-slate-300 py-2 text-sm text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-2/3 rounded-lg bg-slate-800 py-2 text-sm font-medium text-white hover:bg-slate-900 disabled:opacity-50"
                >
                  {saving ? 'Đang lưu...' : 'Lưu vào Database'}
                </button>
              </div>
            </form>
          )}

          {mode === 'edit' && (
            <form onSubmit={handleUpdateMember} className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-700">Thông tin thành viên</p>
              <input
                type="text"
                placeholder="Họ và tên *"
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              <div className="flex gap-2">
                <select
                  value={editForm.gender}
                  onChange={(e) =>
                    setEditForm({ ...editForm, gender: e.target.value as 'male' | 'female' })
                  }
                  className="w-1/2 rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="male">Nam</option>
                  <option value="female">Nữ</option>
                </select>
                <input
                  type="text"
                  placeholder="Vai trò (VD: Trưởng nam)"
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Năm sinh"
                  value={editForm.birthYear}
                  onChange={(e) => setEditForm({ ...editForm, birthYear: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Năm mất"
                  value={editForm.deathYear}
                  onChange={(e) => setEditForm({ ...editForm, deathYear: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <input
                type="text"
                placeholder="Ngày giỗ (VD: 15/08 Âm lịch)"
                value={editForm.lunarDeath}
                onChange={(e) => setEditForm({ ...editForm, lunarDeath: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Nơi ở / Quê quán"
                value={editForm.location}
                onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              />

              {/* <select
                value={editForm.spouseStatus}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    spouseStatus: e.target.value as 'married' | 'divorced' | 'widowed',
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-rose-400 focus:outline-none"
              >
                <option value="married">Tình trạng: Đang chung sống</option>
                <option value="divorced">Tình trạng: Đã ly dị</option>
                <option value="widowed">Tình trạng: Đã mất / Góa</option>
              </select> */}

              <p className="pt-2 text-xs font-semibold text-rose-700">
                Thông tin {editForm.gender === 'male' ? 'Vợ' : 'Chồng'}
              </p>
              <input
                type="text"
                placeholder="Họ và tên vợ/chồng"
                value={editForm.spouseName}
                onChange={(e) => setEditForm({ ...editForm, spouseName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-rose-400 focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Năm sinh"
                  value={editForm.spouseBirthYear}
                  onChange={(e) => setEditForm({ ...editForm, spouseBirthYear: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-rose-400 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Năm mất"
                  value={editForm.spouseDeathYear}
                  onChange={(e) => setEditForm({ ...editForm, spouseDeathYear: e.target.value })}
                  className="w-1/2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-rose-400 focus:outline-none"
                />
              </div>
              <input
                type="text"
                placeholder="Ngày giỗ vợ/chồng (Âm lịch)"
                value={editForm.spouseLunarDeath}
                onChange={(e) => setEditForm({ ...editForm, spouseLunarDeath: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-800 focus:border-rose-400 focus:outline-none"
              />
              <div className="pt-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700">Thông tin tùy chỉnh</p>
                  <button
                    type="button"
                    onClick={() =>
                      setEditForm({
                        ...editForm,
                        customFields: [...editForm.customFields, { label: '', value: '' }],
                      })
                    }
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    + Thêm mục mới
                  </button>
                </div>

                <div className="mt-2 space-y-2">
                  {editForm.customFields.map((field, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="Tên mục (VD: Nghề nghiệp)"
                        value={field.label}
                        onChange={(e) => {
                          const next = [...editForm.customFields];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setEditForm({ ...editForm, customFields: next });
                        }}
                        className="w-2/5 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Nội dung"
                        value={field.value}
                        onChange={(e) => {
                          const next = [...editForm.customFields];
                          next[idx] = { ...next[idx], value: e.target.value };
                          setEditForm({ ...editForm, customFields: next });
                        }}
                        className="w-1/2 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = editForm.customFields.filter((_, i) => i !== idx);
                          setEditForm({ ...editForm, customFields: next });
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Xóa mục này"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="w-1/3 rounded-lg border border-slate-300 py-2 text-sm text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-2/3 rounded-lg bg-blue-600 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export default function FamilyTree() {
  return (
    <ReactFlowProvider>
      <FamilyTreeContent />
    </ReactFlowProvider>
  );
}
