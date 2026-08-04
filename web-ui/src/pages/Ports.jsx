import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Search, Activity, Skull, Search as SearchIcon, Server, Circle } from 'lucide-react';
import ServerSelector from '../components/ServerSelector';
import { useServers } from '../utils/ServerContext';

const API_URL = '/api';

export default function Ports() {
  const [ports, setPorts] = useState([]);
  const [search, setSearch] = useState('');
  const [portToKill, setPortToKill] = useState('');
  const [freeParams, setFreeParams] = useState({ start: 10000, end: 20000, count: 5 });
  const [freePorts, setFreePorts] = useState([]);
  const [serverId, setServerId] = useState(null);
  const { servers: serverList } = useServers();
  const serverInfo = serverId ? serverList.find(s => s.id === serverId) : null;

  const fetchPorts = useCallback(async () => {
    try {
      const params = serverId ? `?server_id=${serverId}` : '';
      const res = await axios.get(`${API_URL}/ports${params}`);
      setPorts(res.data);
    } catch (err) {}
  }, [serverId]);

  useEffect(() => {
    fetchPorts();
    const intv = setInterval(fetchPorts, 15000);
    return () => clearInterval(intv);
  }, [fetchPorts]);

  const handleKill = async () => {
    if (!portToKill) return;
    const target = serverId ? `服务器 #${serverId}` : '本机';
    if (!window.confirm(`确认要在${target}上强制释放端口 ${portToKill} 吗？`)) return;
    try {
      const params = serverId ? `?server_id=${serverId}` : '';
      await axios.delete(`${API_URL}/ports/${portToKill}${params}`);
      alert(`成功释放${target}端口 ${portToKill}`);
      setPortToKill('');
      fetchPorts();
    } catch (err) {
      alert(`释放失败: ${err.response?.data?.detail || err.message}`);
    }
  };

  const handleFindFree = async () => {
    try {
      let params = `start=${freeParams.start}&end=${freeParams.end}&count=${freeParams.count}`;
      if (serverId) params += `&server_id=${serverId}`;
      const res = await axios.get(`${API_URL}/ports/free?${params}`);
      setFreePorts(res.data.free_ports || []);
    } catch (err) {
      alert('查找空闲端口失败');
    }
  };

  const total = ports.length;
  const associated = ports.filter(p => p.service_name !== '外部进程').length;
  const external = total - associated;

  const filteredPorts = ports.filter(p => 
    String(p.port).includes(search) || 
    p.process_name.toLowerCase().includes(search.toLowerCase()) || 
    p.service_name.toLowerCase().includes(search.toLowerCase())
  );

  const targetLabel = serverInfo ? `${serverInfo.name} (${serverInfo.host})` : '本机';

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <div>
          <h2 style={{ marginBottom: '0.25rem' }}>🔌 端口与服务映射管理</h2>
          <p style={{ margin: 0, color: 'var(--sp-text-muted)' }}>实时扫描活动端口情况，快速定位端口占用并强制释放</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <span style={{ color: 'var(--sp-text-muted)', fontSize: '0.85rem' }}>管理目标:</span>
          <ServerSelector value={serverId} onChange={setServerId} />
          {serverInfo && (
            <span style={{
              padding: '0.3rem 0.75rem', borderRadius: '6px', fontSize: '0.8rem',
              background: serverInfo.status === 'online' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
              border: `1px solid ${serverInfo.status === 'online' ? 'var(--sp-success)' : 'var(--sp-error)'}`,
              color: serverInfo.status === 'online' ? 'var(--sp-success)' : 'var(--sp-error)',
            }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Circle size={12} color={serverInfo.status === 'online' ? 'var(--sp-success)' : 'var(--sp-error)'} fill={serverInfo.status === 'online' ? 'var(--sp-success)' : 'var(--sp-error)'} />
                {serverInfo.status === 'online' ? '在线 (SSH)' : '离线'}
              </span>
            </span>
          )}
        </div>
      </div>

      <div className="card-grid">
        <div className="sp-card stat-card">
          <span className="stat-title">📶 总监听端口</span>
          <span className="stat-value">{total}</span>
        </div>
        <div className="sp-card stat-card" style={{ borderLeft: '4px solid var(--sp-primary)' }}>
          <span className="stat-title">🔗 已关联面板服务</span>
          <span className="stat-value" style={{ color: 'var(--sp-primary)' }}>{associated}</span>
        </div>
        <div className="sp-card stat-card" style={{ borderLeft: '4px solid var(--sp-text-muted)' }}>
          <span className="stat-title">👻 外部不受控进程</span>
          <span className="stat-value" style={{ color: 'var(--sp-text-muted)' }}>{external}</span>
        </div>
      </div>

      <div className="sp-card" style={{ padding: '2rem', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><SearchIcon size={18} color="var(--sp-primary)" /> 端口检索与视图 <span style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)', fontWeight: 400 }}>- {targetLabel}</span></h3>
          <div style={{ position: 'relative', width: '300px' }}>
            <SearchIcon size={18} style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--sp-text-muted)' }} />
            <input 
              type="text" 
              className="form-control" 
              style={{ paddingLeft: '2.5rem' }} 
              placeholder="搜索 (端口/进程名/服务名)" 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
            />
          </div>
        </div>

        <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
          <table className="custom-table">
            <thead style={{ position: 'sticky', top: 0, background: 'var(--sp-page-bg)' }}>
              <tr>
                <th>端口号</th>
                <th>实际作用</th>
                <th>协议</th>
                <th>进程名</th>
                <th>PID (进程标识)</th>
                <th>面板所属服务</th>
              </tr>
            </thead>
            <tbody>
              {filteredPorts.map((p, idx) => (
                <tr key={idx}>
                  <td><span className="badge badge-default" style={{ fontSize: '1rem' }}>{p.port}</span></td>
                  <td><span style={{ color: p.actual_function === '未知' ? 'var(--sp-text-muted)' : 'var(--sp-primary)', fontWeight: p.actual_function === '未知' ? 400 : 500 }}>{p.actual_function}</span></td>
                  <td>{p.protocol}</td>
                  <td><code>{p.process_name}</code></td>
                  <td>{p.pid}</td>
                  <td>
                    {p.service_name !== '外部进程' ? (
                      <span className="badge badge-success">{p.service_name}</span>
                    ) : (
                      <span style={{ color: 'var(--sp-text-muted)' }}>外部进程</span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredPorts.length === 0 && (
                <tr><td colSpan="6" style={{ textAlign: 'center', padding: '2rem' }}>无匹配结果</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
        <div className="sp-card" style={{ padding: '2rem' }}>
          <h3 style={{ color: 'var(--sp-error)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Skull size={20}/> 强制释放端口 <span style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)', fontWeight: 400 }}>- {targetLabel}</span></h3>
          <p style={{ marginBottom: '1.5rem' }}>如果端口被占用导致服务无法启动，可以输入端口号并强制结束对应进程。</p>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <input type="number" className="form-control" placeholder="输入端口号" value={portToKill} onChange={e => setPortToKill(e.target.value)} />
            <button className="btn btn-danger" style={{ whiteSpace: 'nowrap' }} onClick={handleKill}>☠️ 杀死进程</button>
          </div>
        </div>

        <div className="sp-card" style={{ padding: '2rem' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Activity size={20}/> 寻找空闲端口 <span style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)', fontWeight: 400 }}>- {targetLabel}</span></h3>
          <p style={{ marginBottom: '1.5rem' }}>注册新服务不知道用哪个端口？让系统为您推荐。</p>
          <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
            <input type="number" className="form-control" placeholder="起始" value={freeParams.start} onChange={e => setFreeParams({...freeParams, start: e.target.value})} />
            <input type="number" className="form-control" placeholder="结束" value={freeParams.end} onChange={e => setFreeParams({...freeParams, end: e.target.value})} />
            <input type="number" className="form-control" placeholder="数量" value={freeParams.count} onChange={e => setFreeParams({...freeParams, count: e.target.value})} />
            <button className="btn btn-primary" onClick={handleFindFree}>查找</button>
          </div>
          {freePorts.length > 0 && (
            <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid var(--sp-success)', borderRadius: '6px' }}>
              <strong style={{ color: 'var(--sp-success)' }}>推荐端口: </strong>
              {freePorts.map(fp => <span key={fp} className="badge badge-success" style={{ margin: '0 0.25rem' }}>{fp}</span>)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
