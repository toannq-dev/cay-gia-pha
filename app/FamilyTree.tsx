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
} from 'lucide-react';
import { supabase } from '../lib/supabase';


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
      </div>

      {data.spouseName && (
        <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
          <Heart size={12} className="shrink-0 text-rose-500" />
          <span className="truncate font-medium text-slate-700">{data.spouseName}</span>
          {data.spouseBirthYear && (
            <span className="shrink-0 text-slate-400">({data.spouseBirthYear})</span>
          )}
        </div>
      )}

      <Handle type="source" position={Position.Bottom} className="!bg-slate-400" />
    </div>
  );
}

const nodeTypes = { member: MemberNode };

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

  const { setCenter, getNodes } = useReactFlow();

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
  });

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
      },
    }));

    const loadedEdges: Edge[] = rows
      .filter((row) => row.parent_id)
      .map((row) => ({
        id: `e${row.parent_id}-${row.id}`,
        source: row.parent_id!,
        target: row.id,
        type: 'smoothstep',
        style: { stroke: '#64748b', strokeWidth: 2 },
      }));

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
      <div className="absolute top-4 left-4 z-20 flex flex-wrap items-center gap-2.5">
        <div className="rounded-xl bg-white/95 px-4 py-2 shadow-sm backdrop-blur">
          <h1 className="text-base font-bold text-slate-800">Cây Gia Phả Họ Nguyễn</h1>
          <p className="text-xs text-slate-500">
            {loading ? 'Đang tải...' : `${nodes.length} thành viên`}
          </p>
        </div>

        {/* Ô tìm kiếm nhanh */}
        <div className="relative">
          <div className="flex items-center rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur focus-within:border-blue-500">
            <Search size={16} className="mr-2 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm tên thành viên / vợ chồng..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              className="w-56 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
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
            <div className="absolute top-12 left-0 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              {searchResults.length > 0 ? (
                <ul className="max-h-64 overflow-y-auto py-1">
                  {searchResults.map((node) => (
                    <li key={node.id}>
                      <button
                        onClick={() => focusOnNode(node)}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-blue-50"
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

        {/* Nút mở danh sách ngày giỗ âm lịch */}
        <button
          onClick={() => setShowMemorialModal(true)}
          className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800 shadow-sm hover:bg-amber-100"
        >
          <ScrollText size={16} />
          <span>Ngày giỗ ({memorialList.length})</span>
        </button>

        {/* Nút xuất ảnh PNG */}
        <button
          onClick={handleExportPng}
          disabled={exporting || nodes.length === 0}
          className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-slate-900 disabled:opacity-50"
        >
          {exporting ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Download size={16} />
          )}
          <span>{exporting ? 'Đang xuất...' : 'Xuất ảnh PNG'}</span>
        </button>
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

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onPaneClick={() => setShowSuggestions(false)}
        nodeTypes={nodeTypes}
        fitView
      >
        <Background color="#cbd5e1" gap={20} />
        <Controls />
        <MiniMap nodeColor={(n) => (n.data?.gender === 'male' ? '#3b82f6' : '#f472b6')} />
      </ReactFlow>

      {/* Bảng chi tiết / Thêm con / Chỉnh sửa bên phải */}
      {selectedNode && (
        <div className="absolute top-4 right-4 z-20 max-h-[calc(100vh-2rem)] w-80 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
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
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
                <div className="flex items-center gap-2">
                  <Calendar size={16} className="text-slate-400" />
                  <span>Năm sinh: {selectedNode.data.birthYear}</span>
                </div>
                {selectedNode.data.deathYear && (
                  <div className="flex items-center gap-2">
                    <Calendar size={16} className="text-amber-500" />
                    <span>
                      Mất: {selectedNode.data.deathYear}{' '}
                      {selectedNode.data.lunarDeath ? `(${selectedNode.data.lunarDeath})` : ''}
                    </span>
                  </div>
                )}
                {selectedNode.data.location && (
                  <div className="flex items-center gap-2">
                    <MapPin size={16} className="text-slate-400" />
                    <span>Nơi ở: {selectedNode.data.location}</span>
                  </div>
                )}

                {selectedNode.data.spouseName && (
                  <div className="mt-3 rounded-xl bg-rose-50/70 p-3 text-xs text-slate-700">
                    <div className="flex items-center gap-1.5 font-semibold text-rose-700">
                      <Heart size={13} />
                      <span>
                        {selectedNode.data.gender === 'male' ? 'Vợ' : 'Chồng'}:{' '}
                        {selectedNode.data.spouseName}
                      </span>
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
              </div>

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
