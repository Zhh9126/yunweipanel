import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { Monitor as MonitorIcon, Cpu, MemoryStick, HardDrive, Server, Activity, Clock, Wifi, WifiOff, AlertTriangle, Link2, Copy, Check, Radio, Play, Pause, ChevronLeft, ChevronRight, Timer } from 'lucide-react';
import { bjTime } from '../utils/time';

const API_URL = '/api';
const THRESHOLDS = { cpu: 85, mem: 85, disk: 90 };
const colorOf = (pct) => pct > 85 ? 'var(--sp-error)' : pct > 65 ? 'var(--sp-warning)' : 'var(--sp-success)';

function GaugeRing({ pct, size = 90, strokeWidth = 7, label, icon }) {
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const c = colorOf(pct);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem' }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={strokeWidth} />
          <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={c} strokeWidth={strokeWidth}
            strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.8s ease, stroke 0.5s' }} />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: size > 70 ? '1.1rem' : '0.85rem', fontWeight: 700, color: c }}>{Math.round(pct)}%</span>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', color: 'var(--sp-text-muted)', fontSize: '0.62rem' }}>
        {icon}{label}
      </div>
    </div>
  );
}

function MiniBar({ pct }) {
  return (
    <div style={{ height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, borderRadius: 2, background: colorOf(pct), transition: 'width 0.6s' }} />
    </div>
  );
}

function AlertToast({ alerts, onDismiss }) {
  return (
    <div style={{ position: 'fixed', top: '0.5rem', right: '0.5rem', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: '0.3rem', pointerEvents: 'none' }}>
      {alerts.map(a => (
        <div key={a.id} style={{
          pointerEvents: 'auto',
          background: 'var(--sp-error)',
          color: 'var(--sp-text-on-dark)', padding: '0.5rem 0.7rem', borderRadius: 8,
          boxShadow: '0 8px 32px rgba(239,68,68,0.3)', display: 'flex', alignItems: 'center', gap: '0.4rem',
          fontSize: '0.72rem', fontWeight: 500, maxWidth: 280,
          animation: 'slideInRight 0.3s ease-out',
        }}>
          <AlertTriangle size={13} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>{a.server}</div>
            <div style={{ fontSize: '0.65rem', opacity: 0.9 }}>{a.message}</div>
          </div>
          <button onClick={() => onDismiss(a.id)} style={{ background: 'none', border: 'none', color: 'var(--sp-text-on-dark)', cursor: 'pointer', opacity: 0.7, padding: 0, fontSize: '0.9rem' }}>&times;</button>
        </div>
      ))}
    </div>
  );
}

export default function MonitorPage({ standalone = false }) {
  const [overview, setOverview] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [carouselOn, setCarouselOn] = useState(standalone);
  const [carouselInterval, setCarouselInterval] = useState(10);
  const [alerts, setAlerts] = useState([]);
  const [copied, setCopied] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [carouselProgress, setCarouselProgress] = useState(0);
  const [onlineCount, setOnlineCount] = useState(0);
  const prevDataRef = useRef({});
  const prevDetailRef = useRef(null);
  const carouselTimerRef = useRef(null);
  const carouselTickRef = useRef(null);
  const alertIdRef = useRef(0);
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const overviewRef = useRef([]);
  const selectedIdRef = useRef(null);
  const containerRef = useRef(null);

  const [dims, setDims] = useState({ w: window.innerWidth, h: window.innerHeight });

  selectedIdRef.current = selectedId;

  useEffect(() => {
    const onResize = () => setDims({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isMobile = dims.w < 768;
  const isSmall = dims.h < 600;
  const gaugeSize = isSmall ? 60 : isMobile ? 70 : 90;

  const addAlert = useCallback((server, message) => {
    const id = ++alertIdRef.current;
    setAlerts(prev => [...prev.slice(-4), { id, server, message }]);
    setTimeout(() => setAlerts(prev => prev.filter(a => a.id !== id)), 5000);
  }, []);

  const checkThresholds = useCallback((server) => {
    const prev = prevDataRef.current[server.server_id] || {};
    const name = server.name || (server.server_id === 0 ? '本机' : `服务器#${server.server_id}`);
    if (server.cpu_percent > THRESHOLDS.cpu && (prev.cpu_percent || 0) <= THRESHOLDS.cpu) addAlert(name, `CPU ${server.cpu_percent}% > ${THRESHOLDS.cpu}%`);
    if (server.mem_percent > THRESHOLDS.mem && (prev.mem_percent || 0) <= THRESHOLDS.mem) addAlert(name, `内存 ${server.mem_percent}% > ${THRESHOLDS.mem}%`);
    if (server.disk_percent > THRESHOLDS.disk && (prev.disk_percent || 0) <= THRESHOLDS.disk) addAlert(name, `磁盘 ${server.disk_percent}% > ${THRESHOLDS.disk}%`);
    prevDataRef.current[server.server_id] = { cpu_percent: server.cpu_percent, mem_percent: server.mem_percent, disk_percent: server.disk_percent };
  }, [addAlert]);

  const connectWs = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/api/servers/ws/monitor`);
    wsRef.current = ws;
    ws.onopen = () => { setWsConnected(true); };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'overview') {
          const data = msg.data;
          overviewRef.current = data;
          setOverview(data);
          setLastRefresh(new Date());
          data.forEach(s => { if (s.status === 'online') checkThresholds(s); });
          const sid = selectedIdRef.current;
          if (sid !== null) {
            const sel = data.find(s => s.server_id === sid);
            if (sel) {
              setDetail(prev => { const merged = { ...prev, ...sel, server_id: sid }; prevDetailRef.current = merged; return merged; });
            }
          }
          const onlineCnt = data.filter(s => s.status === 'online').length;
          setOnlineCount(onlineCnt);
        }
      } catch (e) {}
    };
    ws.onclose = () => { setWsConnected(false); wsRef.current = null; if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = setTimeout(() => connectWs(), 3000); };
    ws.onerror = () => { ws.close(); };
  }, [checkThresholds]);

  useEffect(() => {
    connectWs();
    const hb = setInterval(() => { if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send('ping'); }, 30000);
    return () => { clearInterval(hb); if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current); if (wsRef.current) { wsRef.current.onclose = null; wsRef.current.close(); } };
  }, [connectWs]);

  const fetchDetail = useCallback(async (sid) => {
    if (sid === null) return;
    const sel = overviewRef.current.find(s => s.server_id === sid);
    if (sel && sel.cpu_model) {
      setDetail(prev => { const merged = { ...prev, ...sel, server_id: sid }; prevDetailRef.current = merged; return merged; });
      return;
    }
    try {
      const t = Date.now();
      if (sid === 0) {
        const res = await axios.get(`${API_URL}/servers/local/info?t=${t}`, { timeout: 10000 });
        prevDetailRef.current = res.data; setDetail(res.data);
      } else {
        const res = await axios.get(`${API_URL}/servers/${sid}/info?t=${t}`, { timeout: 10000 });
        const raw = res.data;
        const parsed = { ...raw, server_id: sid };
        if (raw.memory) {
          const lines = raw.memory.split('\n');
          if (lines.length >= 2) { const parts = lines[1].split(/\s+/); if (parts.length >= 3) { parsed.mem_total_gb = parts[1]; parsed.mem_used_gb = parts[2]; } }
        }
        if (raw.cpu) { const lines = raw.cpu.split('\n'); parsed.cpu_cores = lines[0] || ''; parsed.cpu_model = lines[1]?.replace('model name\t: ', '') || ''; }
        prevDetailRef.current = parsed; setDetail(parsed);
      }
    } catch (e) {}
  }, []);

  useEffect(() => { if (overview.length > 0 && selectedId === null) { const first = overview.find(s => s.status === 'online'); if (first) setSelectedId(first.server_id); } }, [overview, selectedId]);

  useEffect(() => {
    if (selectedId === null) return;
    const sel = overviewRef.current.find(s => s.server_id === selectedId);
    if (sel) {
      setDetail(prev => { const merged = { ...prev, ...sel, server_id: selectedId }; prevDetailRef.current = merged; return merged; });
    }
    fetchDetail(selectedId);
  }, [selectedId, fetchDetail]);

  const goToNext = useCallback(() => {
    const servers = overviewRef.current.filter(s => s.status === 'online');
    if (servers.length <= 1) return;
    const idx = servers.findIndex(s => s.server_id === selectedIdRef.current);
    setSelectedId(servers[(idx + 1) % servers.length].server_id);
    setCarouselProgress(0);
  }, []);

  const goToPrev = useCallback(() => {
    const servers = overviewRef.current.filter(s => s.status === 'online');
    if (servers.length <= 1) return;
    const idx = servers.findIndex(s => s.server_id === selectedIdRef.current);
    setSelectedId(servers[(idx - 1 + servers.length) % servers.length].server_id);
    setCarouselProgress(0);
  }, []);

  useEffect(() => {
    if (carouselTickRef.current) clearInterval(carouselTickRef.current);
    if (carouselTimerRef.current) clearTimeout(carouselTimerRef.current);
    if (!carouselOn) return;
    const onlineCount = overviewRef.current.filter(s => s.status === 'online').length;
    if (onlineCount <= 1) return;
    setCarouselProgress(0);
    let elapsed = 0;
    carouselTickRef.current = setInterval(() => { elapsed += 100; setCarouselProgress(Math.min(elapsed / (carouselInterval * 1000), 1)); }, 100);
    carouselTimerRef.current = setTimeout(function tick() { goToNext(); elapsed = 0; carouselTimerRef.current = setTimeout(tick, carouselInterval * 1000); }, carouselInterval * 1000);
    return () => { if (carouselTickRef.current) clearInterval(carouselTickRef.current); if (carouselTimerRef.current) clearTimeout(carouselTimerRef.current); };
  }, [carouselOn, carouselInterval, goToNext, onlineCount]);

  const toggleCarousel = () => { setCarouselOn(prev => !prev); setCarouselProgress(0); };
  const copyStandaloneUrl = () => { navigator.clipboard.writeText(`${window.location.origin}/monitor?standalone=1`).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); };

  const selectedName = overview.find(s => s.server_id === selectedId)?.name || (selectedId === 0 ? '本机' : '服务器');
  const onlineServers = overview.filter(s => s.status === 'online');
  const currentIdx = onlineServers.findIndex(s => s.server_id === selectedId);

  const fmtDisk = (d) => {
    if (!d) return 'N/A';
    if (d.disk_total_gb && d.disk_used_gb) return `${d.disk_used_gb}G / ${d.disk_total_gb}G`;
    if (typeof d.disk === 'string' && d.disk !== 'N/A') return d.disk;
    return 'N/A';
  };

  const fmtOs = (d) => {
    if (!d) return 'N/A';
    if (d.os && d.os !== 'N/A') {
      const s = d.os.replace(/PRETTY_NAME="?/gi, '').replace(/"?$/,'').split('\n')[0].trim();
      return s || 'N/A';
    }
    if (d.platform) return d.platform;
    return 'N/A';
  };

  const fmtMem = (d) => {
    if (!d) return 'N/A';
    if (d.mem_total_gb && d.mem_used_gb) return `${d.mem_used_gb}G / ${d.mem_total_gb}G`;
    if (d.memory && d.memory !== 'N/A') {
      const lines = d.memory.split('\n');
      if (lines.length >= 2) { const p = lines[1].split(/\s+/); if (p.length >= 3) return `${p[2]} / ${p[1]}`; }
    }
    return 'N/A';
  };

  // P0-4：采集口径徽标 —— eBPF 生效时显示绿色 eBPF，否则显示灰色降级口径（exec/psutil）
  const renderSourceBadge = (s) => {
    const ebpfOn = s.ebpf_active === true;
    const label = ebpfOn ? 'eBPF' : (s.source || 'exec');
    return (
      <span title={ebpfOn ? '指标由内核态 eBPF 采集' : `eBPF 未生效，当前采集口径: ${label}（目标机无 bcc/内核不支持时自动降级）`} style={{
        fontSize: '0.55rem', fontWeight: 700, padding: '0 0.3rem', borderRadius: 3, lineHeight: '14px',
        background: ebpfOn ? 'rgba(34,197,94,0.15)' : 'rgba(100,116,139,0.15)',
        color: ebpfOn ? 'var(--sp-success)' : 'var(--sp-text-muted)',
        border: `1px solid ${ebpfOn ? 'rgba(34,197,94,0.35)' : 'rgba(100,116,139,0.3)'}`,
        flexShrink: 0,
      }}>{label}</span>
    );
  };

  const renderServerCard = (s) => {
    const online = s.status === 'online';
    const active = selectedId === s.server_id;
    return (
      <div key={s.server_id} onClick={() => { setSelectedId(s.server_id); setCarouselProgress(0); }} style={{
        padding: isSmall ? '0.4rem 0.5rem' : '0.5rem 0.6rem', cursor: 'pointer', transition: 'all 0.2s',
        border: active ? '1px solid var(--sp-primary)' : '1px solid transparent',
        background: active ? 'rgba(13, 148, 136,0.08)' : 'rgba(255,255,255,0.02)',
        borderRadius: 6, marginBottom: '0.25rem',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', minWidth: 0 }}>
            {online ? <Wifi size={10} color="var(--sp-success)" /> : <WifiOff size={10} color="var(--sp-error)" />}
            <strong style={{ fontSize: '0.72rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</strong>
            {online && renderSourceBadge(s)}
          </div>
          <span style={{ fontSize: '0.6rem', color: 'var(--sp-text-muted)', flexShrink: 0 }}>{s.host}</span>
        </div>
        {online && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            {[{ label: 'CPU', pct: s.cpu_percent }, { label: 'MEM', pct: s.mem_percent }, { label: 'DISK', pct: s.disk_percent }].map(m => (
              <div key={m.label} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ fontSize: '0.58rem', color: 'var(--sp-text-muted)', width: 22, flexShrink: 0 }}>{m.label}</span>
                <div style={{ flex: 1 }}><MiniBar pct={m.pct} /></div>
                <span style={{ fontSize: '0.62rem', fontWeight: 600, width: 28, textAlign: 'right', color: colorOf(m.pct) }}>{Math.round(m.pct)}%</span>
              </div>
            ))}
          </div>
        )}
        {!online && <div style={{ textAlign: 'center', color: 'var(--sp-error)', fontSize: '0.65rem', padding: '0.15rem 0' }}>离线</div>}
      </div>
    );
  };

  const renderDetail = () => {
    const d = detail || prevDetailRef.current;
    if (!d) return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--sp-text-muted)', gap: '0.5rem', textAlign: 'center', padding: '1rem' }}>
        <Server size={28} style={{ opacity: 0.3 }} />
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--sp-text-secondary)' }}>暂无监控数据</span>
        <span style={{ fontSize: '0.7rem', maxWidth: 260, lineHeight: 1.5 }}>
          本机指标会自动采集并显示在此处。如需监控远程主机，请在「服务器」页添加主机并通过 SSH 纳管。
        </span>
      </div>
    );
    const infoFs = isSmall ? '0.6rem' : '0.68rem';
    const valFs = isSmall ? '0.65rem' : '0.72rem';
    const rowPad = isSmall ? '0.25rem 0.4rem' : '0.35rem 0.5rem';
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: isSmall ? '0.6rem' : isMobile ? '1rem' : '2rem', padding: isSmall ? '0.3rem 0' : '0.5rem 0', flexShrink: 0 }}>
          <GaugeRing pct={d.cpu_percent || 0} size={gaugeSize} label="CPU" icon={<Cpu size={9} />} />
          <GaugeRing pct={d.mem_percent || 0} size={gaugeSize} label="内存" icon={<MemoryStick size={9} />} />
          <GaugeRing pct={d.disk_percent || 0} size={gaugeSize} label="磁盘" icon={<HardDrive size={9} />} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 1fr', gap: isSmall ? '0.3rem' : '0.4rem', flex: 1, alignContent: 'start' }}>
          {[
            { icon: <MonitorIcon size={11} />, label: '系统', value: fmtOs(d) },
            { icon: <Cpu size={11} />, label: 'CPU', value: d.cpu_model ? `${d.cpu_model} (${d.cpu_cores || '?'}核)` : 'N/A' },
            { icon: <MemoryStick size={11} />, label: '内存', value: fmtMem(d) },
            { icon: <HardDrive size={11} />, label: '磁盘', value: fmtDisk(d) },
            { icon: <Activity size={11} />, label: '负载', value: d.load_1m !== undefined ? `${d.load_1m}` : (d.load || 'N/A') },
            { icon: <Clock size={11} />, label: '运行', value: d.uptime || 'N/A' },
            // P0-4：展示采集口径。eBPF 生效显示"eBPF（内核态）"，否则如实提示降级原因
            { icon: <Radio size={11} />, label: '采集', value: d.ebpf_active ? 'eBPF（内核态）' : `${d.source || 'exec'}（eBPF 未生效，已降级）` },
            ...(d.hostname ? [{ icon: <Server size={11} />, label: '主机名', value: d.hostname }] : []),
            ...(d.kernel ? [{ icon: <Server size={11} />, label: '内核', value: d.kernel }] : []),
          ].map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: rowPad, background: 'rgba(255,255,255,0.03)', borderRadius: 5 }}>
              <span style={{ color: 'var(--sp-primary)', flexShrink: 0 }}>{item.icon}</span>
              <span style={{ fontSize: infoFs, color: 'var(--sp-text-muted)', flexShrink: 0 }}>{item.label}</span>
              <span style={{ fontSize: valFs, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.value}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderCarouselBar = () => {
    if (!carouselOn || onlineServers.length <= 1) return null;
    return (
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(15, 23, 42,0.3)', padding: isSmall ? '0.3rem 0.5rem' : '0.4rem 0.6rem', backdropFilter: 'blur(8px)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button onClick={goToPrev} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 5, color: 'var(--sp-text-on-dark)', cursor: 'pointer', padding: '0.15rem', display: 'flex' }}>
            <ChevronLeft size={14} />
          </button>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.7)' }}>
                {currentIdx + 1}/{onlineServers.length} {selectedName}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                <Timer size={9} style={{ color: 'rgba(255,255,255,0.5)' }} />
                <select value={carouselInterval} onChange={e => setCarouselInterval(Number(e.target.value))} style={{
                  background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: 3, color: 'var(--sp-text-on-dark)', padding: '0.05rem 0.2rem', fontSize: '0.6rem', cursor: 'pointer',
                }}>
                  {[5,10,15,20,30,60].map(v => <option key={v} value={v} style={{ background: 'var(--sp-sidebar-bg)', color: 'var(--sp-page-bg)' }}>{v}秒</option>)}
                </select>
              </div>
            </div>
            <div style={{ height: 2, borderRadius: 1, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${carouselProgress * 100}%`, borderRadius: 1, background: 'var(--sp-primary)', transition: 'width 0.1s linear' }} />
            </div>
          </div>
          <button onClick={goToNext} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 5, color: 'var(--sp-text-on-dark)', cursor: 'pointer', padding: '0.15rem', display: 'flex' }}>
            <ChevronRight size={14} />
          </button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.2rem', marginTop: '0.25rem' }}>
          {onlineServers.map(s => (
            <div key={s.server_id} onClick={() => { setSelectedId(s.server_id); setCarouselProgress(0); }} style={{
              width: s.server_id === selectedId ? 14 : 5, height: 5, borderRadius: 3,
              background: s.server_id === selectedId ? 'var(--sp-primary)' : 'rgba(255,255,255,0.2)',
              transition: 'all 0.3s', cursor: 'pointer',
            }} />
          ))}
        </div>
      </div>
    );
  };

  const headerH = isSmall ? 36 : 42;

  return (
    <>
      <style>{`@keyframes slideInRight{from{transform:translateX(100%);opacity:0}to{transform:translateX(0);opacity:1}}`}</style>
      <AlertToast alerts={alerts} onDismiss={(id) => setAlerts(prev => prev.filter(a => a.id !== id))} />
      <div ref={containerRef} style={{ height: standalone ? '100vh' : 'calc(100vh - 4rem)', display: 'flex', flexDirection: 'column', background: 'var(--sp-border-base)', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ height: headerH, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: isSmall ? '0 0.5rem' : '0 0.75rem', borderBottom: '1px solid var(--sp-border-base)', flexShrink: 0, background: 'rgba(15, 23, 42,0.15)', gap: '0.3rem' }}>
          <h2 style={{ margin: 0, fontSize: isSmall ? '0.85rem' : '0.95rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Activity size={14} color="var(--sp-primary)" /> 监控
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.6rem', color: wsConnected ? 'var(--sp-success)' : 'var(--sp-error)' }}>
              <Radio size={9} /> {wsConnected ? '实时' : '断开'}
            </span>
          </h2>
          <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
            {lastRefresh && !isMobile && <span style={{ fontSize: '0.6rem', color: 'var(--sp-text-muted)' }}>{bjTime(lastRefresh.toISOString())}</span>}
            <button className={`btn ${carouselOn ? 'btn-primary' : 'btn-outline'}`} onClick={toggleCarousel} style={{ padding: '0.15rem 0.4rem', fontSize: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
              {carouselOn ? <Pause size={10} /> : <Play size={10} />}
              {carouselOn ? '停止' : '轮播'}
            </button>
            <button className="btn btn-outline" onClick={copyStandaloneUrl} style={{ padding: '0.15rem 0.4rem', fontSize: '0.65rem' }}>
              {copied ? <Check size={10} color="var(--sp-success)" /> : <Link2 size={10} />}
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, display: 'flex', gap: isSmall ? '0.3rem' : isMobile ? '0.4rem' : '0.75rem', minHeight: 0, padding: isSmall ? '0.3rem' : '0.5rem 0.75rem', overflow: 'hidden' }}>
          {/* Left: Server list */}
          <div style={{ flex: isMobile ? '0 0 140px' : isSmall ? '0 0 170px' : '0 0 210px', display: 'flex', flexDirection: 'column', gap: 0, overflowY: 'auto', paddingRight: '0.1rem' }}>
            {overview.map(s => renderServerCard(s))}
          </div>

          {/* Right: Detail */}
          <div className="sp-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: isSmall ? '0.4rem' : '0.6rem', position: 'relative' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: isSmall ? '0.3rem' : '0.5rem', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <div style={{ width: isSmall ? 22 : 26, height: isSmall ? 22 : 26, borderRadius: 6, background: 'rgba(13, 148, 136,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Server size={isSmall ? 12 : 13} color="var(--sp-primary)" />
                </div>
                <h3 style={{ margin: 0, fontSize: isSmall ? '0.82rem' : '0.9rem' }}>{selectedName}</h3>
                {selectedId !== 0 && <span style={{ fontSize: '0.65rem', color: 'var(--sp-text-muted)' }}>{overview.find(s => s.server_id === selectedId)?.host}</span>}
              </div>
              {selectedId !== 0 && (
                <span className={`badge badge-${overview.find(s => s.server_id === selectedId)?.status === 'online' ? 'success' : 'danger'}`} style={{ fontSize: '0.6rem' }}>
                  {overview.find(s => s.server_id === selectedId)?.status === 'online' ? '在线' : '离线'}
                </span>
              )}
            </div>
            {renderDetail()}
            {renderCarouselBar()}
          </div>
        </div>
      </div>
    </>
  );
}
