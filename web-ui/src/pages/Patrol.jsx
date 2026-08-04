import { bjTime } from '../utils/time';
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { ShieldCheck, Clock, Play, Settings, ChevronDown, ChevronUp, AlertTriangle, CheckCircle, XCircle, Server, Zap, RefreshCw, Loader } from 'lucide-react';
import ServerSelector from '../components/ServerSelector';

const API_URL = '/api';

const scoreColor = (score) => score >= 80 ? 'var(--sp-success)' : score >= 50 ? 'var(--sp-warning)' : 'var(--sp-error)';
const scoreBg = (score) => score >= 80 ? 'var(--sp-success-light)' : score >= 50 ? 'var(--sp-warning-light)' : 'var(--sp-error-light)';
const statusIcon = (status) => status === 'healthy' ? <CheckCircle size={18} color="var(--sp-success)" /> : status === 'warning' ? <AlertTriangle size={18} color="var(--sp-warning)" /> : <XCircle size={18} color="var(--sp-error)" />;
const intervalLabel = (h) => h < 24 ? `${h}小时` : `${h / 24}天`;

function ServicePatrolTab({ serverId }) {
  const [dashboard, setDashboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedService, setExpandedService] = useState(null);
  const [patrolHistory, setPatrolHistory] = useState([]);
  const [triggering, setTriggering] = useState(null);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [scheduleForm, setScheduleForm] = useState({ interval_hours: 168, enabled: true, auto_fix: false });

  useEffect(() => { fetchDashboard(); }, []);

  const fetchDashboard = async () => {
    setLoading(true);
    try { const res = await axios.get(`${API_URL}/patrol/dashboard`); setDashboard(res.data); } catch (e) {}
    setLoading(false);
  };

  const fetchHistory = async (serviceId) => {
    try { const res = await axios.get(`${API_URL}/patrol/results?service_id=${serviceId}&limit=10`); setPatrolHistory(res.data); } catch (e) {}
  };

  const triggerPatrol = async (serviceId) => {
    setTriggering(serviceId);
    try {
      const params = serverId ? `?server_id=${serverId}` : '';
      await axios.post(`${API_URL}/patrol/trigger/${serviceId}${params}`, null, { timeout: 120000 });
      fetchDashboard();
      if (expandedService === serviceId) fetchHistory(serviceId);
    } catch (e) { alert(`巡检失败: ${e.response?.data?.detail || e.message}`); }
    setTriggering(null);
  };

  const saveSchedule = async (serviceId) => {
    try {
      await axios.post(`${API_URL}/patrol/schedules?service_id=${serviceId}&interval_hours=${scheduleForm.interval_hours}&enabled=${scheduleForm.enabled}&auto_fix=${scheduleForm.auto_fix}`);
      fetchDashboard(); setEditingSchedule(null);
    } catch (e) { alert(`保存失败: ${e.response?.data?.detail || e.message}`); }
  };

  const toggleExpand = (serviceId) => {
    if (expandedService === serviceId) { setExpandedService(null); } else { setExpandedService(serviceId); fetchHistory(serviceId); }
  };

  if (loading) return <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--sp-text-muted)' }}>加载中...</div>;
  if (dashboard.length === 0) return <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--sp-text-muted)' }}>暂无服务，请先部署服务</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {dashboard.map(item => (
        <div key={item.service_id} className="sp-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '1.25rem 1.5rem', display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer' }} onClick={() => toggleExpand(item.service_id)}>
            <div style={{ width: 48, height: 48, borderRadius: '50%', background: item.latest_patrol ? scoreBg(item.latest_patrol.health_score) : 'var(--sp-border-base)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `2px solid ${item.latest_patrol ? scoreColor(item.latest_patrol.health_score) : 'var(--sp-border-base)'}` }}>
              {item.latest_patrol ? statusIcon(item.latest_patrol.status) : <ShieldCheck size={20} color="var(--sp-text-muted)" />}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{item.service_name}</h3>
                <span className={`badge badge-${item.service_status === 'running' ? 'success' : 'default'}`}>{item.service_status === 'running' ? '运行中' : '已停止'}</span>
                {item.schedule?.enabled && <span className="badge badge-primary">巡检: {intervalLabel(item.schedule.interval_hours)}</span>}
                {item.schedule?.auto_fix && <span className="badge" style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-primary)', border: '1px solid var(--sp-primary)' }}>自动修复</span>}
              </div>
              {item.latest_patrol ? (
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--sp-text-muted)' }}>
                  上次巡检: {bjTime(item.latest_patrol.created_at)} · 评分: <strong style={{ color: scoreColor(item.latest_patrol.health_score) }}>{item.latest_patrol.health_score.toFixed(0)}</strong>
                </p>
              ) : <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--sp-text-muted)' }}>尚未巡检</p>}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }} onClick={e => e.stopPropagation()}>
              <button className="btn btn-outline" style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }} onClick={() => triggerPatrol(item.service_id)} disabled={triggering === item.service_id}>
                {triggering === item.service_id ? <><Loader size={14} className="animate-spin" /> 巡检中...</> : <><Play size={14} /> 立即巡检</>}
              </button>
              <button className="btn btn-outline" style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }} onClick={() => { setEditingSchedule(item.service_id); setScheduleForm({ interval_hours: item.schedule?.interval_hours || 168, enabled: item.schedule?.enabled !== false, auto_fix: item.schedule?.auto_fix || false }); }}>
                <Settings size={14} /> 调度
              </button>
            </div>
            {expandedService === item.service_id ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </div>

          {editingSchedule === item.service_id && (
            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--sp-border-base)', background: 'var(--sp-page-bg)' }}>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ fontSize: '0.9rem' }}>巡检间隔:</label>
                <select className="form-control" style={{ width: 120 }} value={scheduleForm.interval_hours} onChange={e => setScheduleForm({ ...scheduleForm, interval_hours: parseInt(e.target.value) })}>
                  <option value={6}>每6小时</option><option value={12}>每12小时</option><option value={24}>每天</option><option value={72}>每3天</option><option value={168}>每周</option><option value={720}>每月</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}><input type="checkbox" checked={scheduleForm.enabled} onChange={e => setScheduleForm({ ...scheduleForm, enabled: e.target.checked })} /> 启用自动巡检</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}><input type="checkbox" checked={scheduleForm.auto_fix} onChange={e => setScheduleForm({ ...scheduleForm, auto_fix: e.target.checked })} /> 自动修复</label>
                <button className="btn btn-primary" style={{ padding: '0.4rem 1rem' }} onClick={() => saveSchedule(item.service_id)}>保存</button>
                <button className="btn btn-outline" style={{ padding: '0.4rem 1rem' }} onClick={() => setEditingSchedule(null)}>取消</button>
              </div>
            </div>
          )}

          {expandedService === item.service_id && (
            <div style={{ borderTop: '1px solid var(--sp-border-base)' }}>
              {item.latest_patrol && (
                <div style={{ padding: '1.5rem' }}>
                  <h4 style={{ marginBottom: '1rem', color: scoreColor(item.latest_patrol.health_score) }}>最新巡检报告 · 评分 {item.latest_patrol.health_score.toFixed(0)}</h4>
                  {item.latest_patrol.findings && <div style={{ marginBottom: '1rem' }}><h5 style={{ fontSize: '0.9rem', color: 'var(--sp-text-muted)', marginBottom: '0.5rem' }}>巡检发现</h5><pre style={{ background: 'var(--sp-page-bg)', padding: '1rem', borderRadius: 8, fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: 1.6, border: '1px solid var(--sp-border-base)', color: 'var(--sp-text-primary)' }}>{item.latest_patrol.findings}</pre></div>}
                  {item.latest_patrol.ai_analysis && <div style={{ marginBottom: '1rem' }}><h5 style={{ fontSize: '0.9rem', color: 'var(--sp-primary)', marginBottom: '0.5rem' }}>AI 分析</h5><div style={{ background: 'var(--sp-primary-bg)', padding: '1rem', borderRadius: 8, fontSize: '0.9rem', lineHeight: 1.6, borderLeft: '3px solid var(--sp-primary)' }}>{item.latest_patrol.ai_analysis}</div></div>}
                  {item.latest_patrol.recommendations && <div style={{ marginBottom: '1rem' }}><h5 style={{ fontSize: '0.9rem', color: 'var(--sp-warning)', marginBottom: '0.5rem' }}>修复建议</h5><div style={{ background: 'var(--sp-warning-light)', padding: '1rem', borderRadius: 8, fontSize: '0.9rem', lineHeight: 1.6, borderLeft: '3px solid var(--sp-warning)' }}>{item.latest_patrol.recommendations}</div></div>}
                  {item.latest_patrol.auto_fix_status && item.latest_patrol.auto_fix_status !== 'none' && <div><h5 style={{ fontSize: '0.9rem', color: 'var(--sp-primary-hover)', marginBottom: '0.5rem' }}>自动修复 · {item.latest_patrol.auto_fix_status === 'success' ? '修复成功' : item.latest_patrol.auto_fix_status === 'running' ? '修复中...' : item.latest_patrol.auto_fix_status === 'failed' ? '修复失败' : item.latest_patrol.auto_fix_status}</h5>{item.latest_patrol.auto_fix_result && <pre style={{ background: 'var(--sp-primary-light)', padding: '1rem', borderRadius: 8, fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: 1.6, borderLeft: '3px solid var(--sp-primary-hover)', color: 'var(--sp-text-primary)' }}>{item.latest_patrol.auto_fix_result}</pre>}</div>}
                </div>
              )}
              <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--sp-border-base)' }}>
                <h5 style={{ fontSize: '0.9rem', color: 'var(--sp-text-muted)', marginBottom: '0.75rem' }}>巡检历史</h5>
                {patrolHistory.length === 0 ? <p style={{ color: 'var(--sp-text-muted)', fontSize: '0.85rem' }}>暂无历史记录</p> : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {patrolHistory.map(p => (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem', background: 'var(--sp-page-bg)', borderRadius: 6, fontSize: '0.85rem' }}>
                        {statusIcon(p.status)}<span style={{ color: scoreColor(p.health_score), fontWeight: 600 }}>{p.health_score.toFixed(0)}分</span>
                        <span style={{ color: 'var(--sp-text-muted)' }}>{bjTime(p.created_at)}</span>
                        <span className="badge" style={{ marginLeft: 'auto', fontSize: '0.75rem' }}>{p.triggered_by === 'manual' ? '手动' : '定时'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function ServerPatrolTab() {
  const [servers, setServers] = useState([]);
  const [results, setResults] = useState([]);
  const [triggering, setTriggering] = useState(null);
  const [patrolProgress, setPatrolProgress] = useState(null);
  const [patrolFindings, setPatrolFindings] = useState([]);
  const [expandedPatrol, setExpandedPatrol] = useState(null);
  const [approving, setApproving] = useState(null);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [scheduleForm, setScheduleForm] = useState({ interval_hours: 168, enabled: true, auto_fix: false });

  useEffect(() => {
    fetchServers();
    fetchResults();
  }, []);

  const fetchServers = async () => {
    try { const res = await axios.get(`${API_URL}/patrol/server/list`); setServers(res.data); } catch (e) {}
  };

  const fetchResults = async () => {
    try { const res = await axios.get(`${API_URL}/patrol/server/results?limit=30`); setResults(res.data); } catch (e) {}
  };

  const triggerPatrol = (serverId) => {
    setTriggering(serverId);
    setPatrolProgress({ step: 0, total: 8, label: '初始化...' });
    setPatrolFindings([]);

    const es = new EventSource(`${API_URL}/patrol/server/trigger/stream?server_id=${serverId}&token=${localStorage.getItem('token')}`);

    es.addEventListener('start', (e) => {
      const data = JSON.parse(e.data);
      setPatrolProgress({ step: 0, total: 8, label: `正在巡检 ${data.server_name}...` });
    });

    es.addEventListener('progress', (e) => {
      const data = JSON.parse(e.data);
      setPatrolProgress({ step: data.step, total: data.total, label: data.label });
    });

    es.addEventListener('finding', (e) => {
      const data = JSON.parse(e.data);
      if (data.findings) {
        setPatrolFindings(prev => [...prev, data.findings]);
      }
    });

    es.addEventListener('complete', (e) => {
      es.close();
      setTriggering(null);
      setPatrolProgress(null);
      setPatrolFindings([]);
      fetchResults();
      fetchServers();
    });

    es.onerror = () => {
      es.close();
      setTriggering(null);
      setPatrolProgress(null);
      setPatrolFindings([]);
      fetchResults();
      fetchServers();
    };
  };

  const handleApprove = async (patrolId) => {
    setApproving(patrolId);
    try {
      const res = await axios.post(`${API_URL}/patrol/server/${patrolId}/approve`);
      if (res.data.session_id) {
        alert(`已创建 AI 排障会话 #${res.data.session_id}，请前往 AI 系统运维页面继续操作`);
      } else {
        alert(res.data.message);
      }
    } catch (e) { alert(`操作失败: ${e.response?.data?.detail || e.message}`); }
    setApproving(null);
  };

  const saveSchedule = async (serverId) => {
    try {
      await axios.post(`${API_URL}/patrol/server/schedules?server_id=${serverId}&interval_hours=${scheduleForm.interval_hours}&enabled=${scheduleForm.enabled}&auto_fix=${scheduleForm.auto_fix}`);
      fetchServers();
      setEditingSchedule(null);
    } catch (e) { alert(`保存失败: ${e.response?.data?.detail || e.message}`); }
  };

  const latestByServer = {};
  results.forEach(r => {
    if (!latestByServer[r.server_id]) latestByServer[r.server_id] = r;
  });

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        {servers.map(s => {
          const latest = latestByServer[s.server_id];
          return (
            <div key={s.server_id} className="sp-card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Server size={18} color={s.status === 'online' ? 'var(--sp-success)' : 'var(--sp-error)'} />
                  <strong>{s.name}</strong>
                  {s.schedule?.enabled && <span className="badge badge-primary" style={{ fontSize: '0.65rem' }}>{intervalLabel(s.schedule.interval_hours)}</span>}
                  {s.schedule?.auto_fix && <span className="badge" style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-primary)', border: '1px solid var(--sp-primary)', fontSize: '0.65rem' }}>自动排障</span>}
                </div>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <button className="btn btn-outline" style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem' }} onClick={() => triggerPatrol(s.server_id)} disabled={triggering === s.server_id}>
                    {triggering === s.server_id ? <><Loader size={12} className="animate-spin" /> 巡检中...</> : <><Play size={12} /> 巡检</>}
                  </button>
                  <button className="btn btn-outline" style={{ padding: '0.3rem 0.5rem', fontSize: '0.8rem' }} onClick={() => { setEditingSchedule(s.server_id); setScheduleForm({ interval_hours: s.schedule?.interval_hours || 168, enabled: s.schedule?.enabled !== false, auto_fix: s.schedule?.auto_fix || false }); }}>
                    <Settings size={12} />
                  </button>
                </div>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--sp-text-muted)', marginBottom: '0.5rem' }}>{s.host}</div>
              {triggering === s.server_id && patrolProgress && (
                <div style={{ marginBottom: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                    <span style={{ fontSize: '0.78rem', color: 'var(--sp-primary)' }}>{patrolProgress.label}</span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)' }}>{patrolProgress.step}/{patrolProgress.total}</span>
                  </div>
                  <div style={{ height: 4, borderRadius: 2, background: 'var(--sp-border-base)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${(patrolProgress.step / patrolProgress.total) * 100}%`, borderRadius: 2, background: 'var(--sp-primary)', transition: 'width 0.4s' }} />
                  </div>
                  {patrolFindings.length > 0 && (
                    <div style={{ marginTop: '0.4rem', maxHeight: 80, overflowY: 'auto', fontSize: '0.72rem', color: 'var(--sp-text-muted)', lineHeight: 1.4 }}>
                      {patrolFindings.map((f, i) => <div key={i}>{f}</div>)}
                    </div>
                  )}
                </div>
              )}
              {latest ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  {statusIcon(latest.status)}
                  <span style={{ color: scoreColor(latest.health_score), fontWeight: 700 }}>{latest.health_score.toFixed(0)}分</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--sp-text-muted)' }}>{bjTime(latest.created_at)}</span>
                </div>
              ) : (
                <div style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>尚未巡检</div>
              )}

              {editingSchedule === s.server_id && (
                <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: 'var(--sp-page-bg)', borderRadius: 6 }}>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.82rem' }}>
                    <select className="form-control" style={{ width: 100, padding: '0.2rem 0.4rem', fontSize: '0.78rem' }} value={scheduleForm.interval_hours} onChange={e => setScheduleForm({ ...scheduleForm, interval_hours: parseInt(e.target.value) })}>
                      <option value={6}>6小时</option><option value={12}>12小时</option><option value={24}>每天</option><option value={72}>3天</option><option value={168}>每周</option><option value={720}>每月</option>
                    </select>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}><input type="checkbox" checked={scheduleForm.enabled} onChange={e => setScheduleForm({ ...scheduleForm, enabled: e.target.checked })} /> 启用</label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}><input type="checkbox" checked={scheduleForm.auto_fix} onChange={e => setScheduleForm({ ...scheduleForm, auto_fix: e.target.checked })} /> 自动排障</label>
                    <button className="btn btn-primary" style={{ padding: '0.2rem 0.6rem', fontSize: '0.78rem' }} onClick={() => saveSchedule(s.server_id)}>保存</button>
                    <button className="btn btn-outline" style={{ padding: '0.2rem 0.6rem', fontSize: '0.78rem' }} onClick={() => setEditingSchedule(null)}>取消</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h3 style={{ fontSize: '1rem', marginBottom: '1rem' }}>巡检记录</h3>
      {results.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--sp-text-muted)' }}>暂无巡检记录，点击上方按钮开始巡检</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {results.map(r => (
            <div key={r.id} className="sp-card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer' }} onClick={() => setExpandedPatrol(expandedPatrol === r.id ? null : r.id)}>
                {statusIcon(r.status)}
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <strong>{r.server_name}</strong>
                    <span style={{ color: scoreColor(r.health_score), fontWeight: 700 }}>{r.health_score.toFixed(0)}分</span>
                    {(r.pending_approval?.length > 0 || r.dangerous_items?.length > 0) && <span className="badge badge-warning">需审核</span>}
                    <span className="badge" style={{ fontSize: '0.7rem' }}>{r.triggered_by === 'manual' ? '手动' : '定时'}</span>
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>{bjTime(r.created_at)}</span>
                </div>
                {expandedPatrol === r.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>

              {expandedPatrol === r.id && (
                <div style={{ borderTop: '1px solid var(--sp-border-base)', padding: '1.25rem' }}>
                  {r.findings && <div style={{ marginBottom: '1rem' }}><h5 style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', marginBottom: '0.5rem' }}>巡检发现</h5><pre style={{ background: 'var(--sp-page-bg)', padding: '0.75rem', borderRadius: 8, fontSize: '0.82rem', whiteSpace: 'pre-wrap', lineHeight: 1.5, border: '1px solid var(--sp-border-base)', margin: 0, color: 'var(--sp-text-primary)' }}>{r.findings}</pre></div>}
                  {r.ai_analysis && <div style={{ marginBottom: '1rem' }}><h5 style={{ fontSize: '0.85rem', color: 'var(--sp-primary)', marginBottom: '0.5rem' }}>AI 分析</h5><div style={{ background: 'var(--sp-primary-bg)', padding: '0.75rem', borderRadius: 8, fontSize: '0.85rem', lineHeight: 1.6, borderLeft: '3px solid var(--sp-primary)' }}>{r.ai_analysis}</div></div>}
                  {r.dangerous_items?.length > 0 && <div style={{ marginBottom: '1rem' }}><h5 style={{ fontSize: '0.85rem', color: 'var(--sp-error)', marginBottom: '0.5rem' }}>危险项（不可自动执行）</h5>{r.dangerous_items.map((item, i) => (<div key={i} style={{ background: 'var(--sp-error-light)', padding: '0.75rem', borderRadius: 8, marginBottom: '0.5rem', borderLeft: '3px solid var(--sp-error)' }}><div style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.25rem' }}>{item.type}</div><pre style={{ fontSize: '0.78rem', whiteSpace: 'pre-wrap', margin: '0 0 0.25rem', color: 'var(--sp-text-muted)' }}>{item.description}</pre><div style={{ fontSize: '0.82rem', color: 'var(--sp-warning)' }}>建议: {item.suggestion}</div></div>))}</div>}
                  {r.pending_approval?.length > 0 && <div style={{ marginBottom: '1rem' }}><h5 style={{ fontSize: '0.85rem', color: 'var(--sp-warning)', marginBottom: '0.5rem' }}>待审核项</h5>{r.pending_approval.map((item, i) => (<div key={i} style={{ background: 'var(--sp-warning-light)', padding: '0.75rem', borderRadius: 8, marginBottom: '0.5rem', borderLeft: '3px solid var(--sp-warning)' }}><div style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.25rem' }}>{item.type}</div><pre style={{ fontSize: '0.78rem', whiteSpace: 'pre-wrap', margin: '0 0 0.25rem', color: 'var(--sp-text-muted)' }}>{item.description}</pre><div style={{ fontSize: '0.82rem', color: 'var(--sp-primary)' }}>建议: {item.suggestion}</div></div>))}<button className="btn btn-primary" style={{ marginTop: '0.5rem', fontSize: '0.85rem' }} onClick={() => handleApprove(r.id)} disabled={approving === r.id}><Zap size={14} /> {approving === r.id ? '创建会话中...' : '一键触发 AI 排障'}</button></div>}
                  {r.auto_fixed?.length > 0 && <div><h5 style={{ fontSize: '0.85rem', color: 'var(--sp-primary-hover)', marginBottom: '0.5rem' }}>可自动修复项</h5>{r.auto_fixed.map((item, i) => (<div key={i} style={{ background: 'var(--sp-primary-light)', padding: '0.75rem', borderRadius: 8, marginBottom: '0.5rem', borderLeft: '3px solid var(--sp-primary-hover)', fontSize: '0.82rem' }}><strong>{item.type}</strong>: {item.description} — {item.action}</div>))}</div>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Patrol() {
  const [tab, setTab] = useState('service');
  const [serverId, setServerId] = useState(null);

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h2>AI 巡检中心</h2>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          {tab === 'service' && <ServerSelector value={serverId} onChange={setServerId} />}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0', background: 'var(--sp-border-base)', border: '1px solid var(--sp-border-base)', padding: '4px', borderRadius: '10px', marginBottom: '1.5rem', width: 'fit-content' }}>
        <button
          style={{
            padding: '0.55rem 1.5rem', fontSize: '0.9rem', fontWeight: 600, borderRadius: 8, border: 'none', cursor: 'pointer',
            background: tab === 'service' ? 'var(--sp-primary)' : 'transparent',
            color: tab === 'service' ? 'var(--sp-text-on-dark)' : 'var(--sp-text-muted)',
            transition: 'all 0.2s',
            display: 'flex', alignItems: 'center', gap: '0.4rem',
          }}
          onClick={() => setTab('service')}
        >
          <ShieldCheck size={16} /> 运行服务巡检
        </button>
        <button
          style={{
            padding: '0.55rem 1.5rem', fontSize: '0.9rem', fontWeight: 600, borderRadius: 8, border: 'none', cursor: 'pointer',
            background: tab === 'server' ? 'var(--sp-primary)' : 'transparent',
            color: tab === 'server' ? 'var(--sp-text-on-dark)' : 'var(--sp-text-muted)',
            transition: 'all 0.2s',
            display: 'flex', alignItems: 'center', gap: '0.4rem',
          }}
          onClick={() => setTab('server')}
        >
          <Server size={16} /> 服务器巡检
        </button>
      </div>

      {tab === 'service' ? <ServicePatrolTab serverId={serverId} /> : <ServerPatrolTab />}
    </div>
  );
}
