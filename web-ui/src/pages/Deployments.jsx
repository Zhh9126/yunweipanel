import { bjTime } from '../utils/time';
import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { UploadCloud, CheckCircle, RotateCcw, Clock, RefreshCw, Rocket, AlertTriangle, XCircle, MessageSquare, Package, Search, Bot, Zap } from 'lucide-react';

const API_URL = '/api';

export default function Deployments() {
  const [step, setStep] = useState(1);
  const [serviceName, setServiceName] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [deployMode, setDeployMode] = useState('upload');
  const [serverFilePath, setServerFilePath] = useState('');

  // Step 2 editable fields
  const [deployPath, setDeployPath] = useState('');
  const [startCommand, setStartCommand] = useState('');
  const [installMode, setInstallMode] = useState('source');
  const [version, setVersion] = useState('');
  const [port, setPort] = useState('');
  const [autoFirewall, setAutoFirewall] = useState(false);
  const [protectedFiles, setProtectedFiles] = useState('*.db, *.sqlite3, config.yaml, data/, logs/, .env');
  const [dbConfig, setDbConfig] = useState({ db_type: '', db_host: '', db_port: '', db_name: '', db_user: '', db_password: '', db_url: '' });
  const [showDbConfig, setShowDbConfig] = useState(false);
  const [preserveDbConfig, setPreserveDbConfig] = useState(false);
  const [aiTerminalOutput, setAiTerminalOutput] = useState('');
  const [isAiDeploying, setIsAiDeploying] = useState(false);
  const [aiSessionId, setAiSessionId] = useState(null);
  const [aiChatInput, setAiChatInput] = useState('');
  const aiTerminalRef = useRef(null);
  const [deploying, setDeploying] = useState(false);
  const [result, setResult] = useState(null);

  // History
  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [history, setHistory] = useState([]);
  const [selectedExistingService, setSelectedExistingService] = useState(null);

  // Custom Scripts
  const [activeTab, setActiveTab] = useState('standard'); // 'standard' or 'scripts'
  const [scripts, setScripts] = useState([]);
  const [scriptFile, setScriptFile] = useState(null);
  const [scriptUploading, setScriptUploading] = useState(false);
  const [selectedScript, setSelectedScript] = useState(null);
  const [scriptParams, setScriptParams] = useState({});
  const [scriptLogs, setScriptLogs] = useState([]);
  const [scriptRunning, setScriptRunning] = useState(false);
  const [targetHost, setTargetHost] = useState({ host: '', ssh_port: 22, username: 'root', password: '', deploy_path: '' });

  const buildTarget = () => {
    const h = (targetHost.host || '').trim();
    if (!h) return null;
    return JSON.stringify({
      host: h,
      ssh_port: targetHost.ssh_port ? Number(targetHost.ssh_port) : 22,
      username: targetHost.username || 'root',
      password: targetHost.password || undefined,
      auth_type: 'password',
      deploy_path: targetHost.deploy_path || undefined,
    });
  };

  useEffect(() => {
    if (aiTerminalRef.current) {
      aiTerminalRef.current.scrollTop = aiTerminalRef.current.scrollHeight;
    }
  }, [aiTerminalOutput]);

  useEffect(() => {
    fetchScripts();
  }, []);

  const fetchScripts = () => {
    axios.get(`${API_URL}/scripts`).then(res => setScripts(res.data)).catch(() => {});
  };

  useEffect(() => {
    axios.get(`${API_URL}/services`).then(res => setServices(res.data)).catch(() => {});
  }, []);

  const handleServiceNameChange = (name) => {
    setServiceName(name);
    const found = services.find(s => s.name === name.trim());
    if (found) {
      setSelectedExistingService(found);
      setDeployPath(found.deploy_path || '');
      setStartCommand(found.start_command || '');
      setInstallMode(found.install_mode || 'source');
      if (found.db_config) {
        setDbConfig({ db_type: '', db_host: '', db_port: '', db_name: '', db_user: '', db_password: '', db_url: '', ...found.db_config });
        setShowDbConfig(true);
      }
    } else {
      setSelectedExistingService(null);
    }
  };

  useEffect(() => {
    if (selectedServiceId) {
      axios.get(`${API_URL}/deploy/${selectedServiceId}/history`).then(res => setHistory(res.data)).catch(() => {});
    }
  }, [selectedServiceId]);

  const handleFileDrop = (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const handleSmartUpload = async () => {
    if (!serviceName.trim()) {
      alert('请填写服务名称！');
      return;
    }
    if (!file) {
      alert('请选择需要上传的源码压缩包！');
      return;
    }
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('service_name', serviceName.trim());
    const _tgt = buildTarget();
    if (_tgt) formData.append('target', _tgt);

    try {
      const res = await axios.post(`${API_URL}/deploy/smart-upload`, formData);
      const uploadData = res.data;
      setAnalysis(uploadData);
      
      if (selectedExistingService) {
        setDeployPath(selectedExistingService.deploy_path || uploadData.deploy_path || '');
        setStartCommand(selectedExistingService.start_command || uploadData.start_command || '');
        setInstallMode(selectedExistingService.install_mode || 'source');
        setVersion('');
        uploadData.is_upgrade = true;
        uploadData._from_existing = true;
      } else {
        setDeployPath(uploadData.deploy_path);
        setStartCommand(uploadData.start_command);
        setInstallMode(uploadData.start_command?.includes('docker') ? 'docker' : 'source');
        setVersion(uploadData.is_upgrade ? '' : 'v1.0.0');
      }
      
      try {
        const portRes = await axios.get(`${API_URL}/deploy/recommend-port${buildTarget() ? '?target=' + encodeURIComponent(buildTarget()) : ''}`);
        setPort(portRes.data.port);
      } catch (e) {
        console.warn('获取推荐端口失败:', e);
      }
      setStep(2);
    } catch (err) {
      alert(`上传分析失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handlePathAnalyze = async () => {
    if (!serviceName.trim()) {
      alert('请填写服务名称！');
      return;
    }
    if (!serverFilePath.trim()) {
      alert('请填写服务器上的包路径！');
      return;
    }
    setUploading(true);
    const formData = new FormData();
    formData.append('service_name', serviceName.trim());
    formData.append('file_path', serverFilePath.trim());
    const _tgt = buildTarget();
    if (_tgt) formData.append('target', _tgt);

    try {
      const res = await axios.post(`${API_URL}/deploy/server-path-analyze`, formData);
      const uploadData = res.data;
      setAnalysis(uploadData);

      if (selectedExistingService) {
        setDeployPath(selectedExistingService.deploy_path || uploadData.deploy_path || '');
        setStartCommand(selectedExistingService.start_command || uploadData.start_command || '');
        setInstallMode(selectedExistingService.install_mode || 'source');
        setVersion('');
        uploadData.is_upgrade = true;
        uploadData._from_existing = true;
      } else {
        setDeployPath(uploadData.deploy_path);
        setStartCommand(uploadData.start_command);
        setInstallMode(uploadData.start_command?.includes('docker') ? 'docker' : 'source');
        setVersion(uploadData.is_upgrade ? '' : 'v1.0.0');
      }

      try {
        const portRes = await axios.get(`${API_URL}/deploy/recommend-port${buildTarget() ? '?target=' + encodeURIComponent(buildTarget()) : ''}`);
        setPort(portRes.data.port);
      } catch (e) {
        console.warn('获取推荐端口失败:', e);
      }
      setStep(2);
    } catch (err) {
      alert(`路径分析失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setUploading(false);
    }
  };
  const handleAIAnalyze = async () => {
    if (!analysis || !analysis.file_path) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('file_path', analysis.file_path);
    const _tgt = buildTarget();
    if (_tgt) formData.append('target', _tgt);
    try {
      const res = await axios.post(`${API_URL}/deploy/ai-analyze`, formData);
      const data = res.data;
      if (data.install_mode) setInstallMode(data.install_mode);
      if (data.start_command) setStartCommand(data.start_command);
      if (data.protected_files) setProtectedFiles(data.protected_files);
      alert(`AI 分析完成！\\n推断理由：${data.reasoning || '无'}`);
    } catch (err) {
      alert(`AI 分析失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmDeploy = async (mode) => {
    if (!version.trim()) {
      alert('请填写版本号！');
      return;
    }
    setDeploying(true);
    const formData = new FormData();
    formData.append('service_name', analysis.service_name);
    formData.append('file_path', analysis.file_path);
    formData.append('language', analysis.language);
    formData.append('deploy_path', deployPath);
    formData.append('start_command', startCommand);
    formData.append('version', version || 'v1.0.0');
    formData.append('mode', analysis.is_upgrade ? 'upgrade' : 'new');
    formData.append('install_mode', installMode);
    if (port) formData.append('port', port);
    formData.append('auto_firewall', autoFirewall);
    if (analysis.is_upgrade) {
      formData.append('protected_files', protectedFiles);
    }
    const _tgt = buildTarget();
    if (_tgt) formData.append('target', _tgt);
    const hasDbConfig = dbConfig.db_type || dbConfig.db_host || dbConfig.db_url;
    if (hasDbConfig) formData.append('db_config', JSON.stringify({...dbConfig, preserve_db_config: preserveDbConfig}));

    try {
      const res = await axios.post(`${API_URL}/deploy/confirm`, formData);
      setResult(res.data);
      // refresh services list
      axios.get(`${API_URL}/services`).then(r => setServices(r.data)).catch(() => {});
    } catch (err) {
      alert(`部署失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setDeploying(false);
    }
  };

  const handleAIDeploy = () => {
    if (!version.trim()) {
      alert('请填写版本号！');
      return;
    }
    
    if (!window.confirm("大模型即将全权接管部署任务（请确保重要文件已填写在保留名单中防覆盖）。AI 具备环境预检和自动排障能力。是否继续？")) {
        return;
    }
    
    setStep(4);
    setIsAiDeploying(true);
    setAiTerminalOutput('建立与 AI 运维助手的长连接中...\n');
    setAiSessionId(null);
    
    const formData = new FormData();
    formData.append('service_name', analysis.service_name);
    formData.append('file_path', analysis.file_path);
    formData.append('language', analysis.language);
    formData.append('deploy_path', deployPath);
    formData.append('start_command', startCommand);
    formData.append('version', version || 'v1.0.0');
    formData.append('mode', analysis.is_upgrade ? 'upgrade' : 'new');
    formData.append('install_mode', installMode);
    if (port) formData.append('port', port);
    formData.append('auto_firewall', autoFirewall);
    if (analysis.is_upgrade) {
      formData.append('protected_files', protectedFiles);
    }
    const _tgt = buildTarget();
    if (_tgt) formData.append('target', _tgt);
    const hasDbConfigAI = dbConfig.db_type || dbConfig.db_host || dbConfig.db_url;
    if (hasDbConfigAI) formData.append('db_config', JSON.stringify({...dbConfig, preserve_db_config: preserveDbConfig}));
    
    const params = new URLSearchParams();
    for (const pair of formData.entries()) {
        params.append(pair[0], pair[1]);
    }

    let reconnectAttempts = 0;
    let currentSessionId = null;

    const connect = (sessionId = null) => {
        if (sessionId) {
            params.set('session_id', sessionId);
        }
        const es = new EventSource(`${API_URL}/deploy/ai-execute?${params.toString()}&token=${localStorage.getItem('token')}`);
        
        es.onmessage = (event) => {
            if (event.data === '[DONE]') {
                es.close();
                setIsAiDeploying(false);
                setResult({ message: 'AI 托管部署已完成！' });
                axios.get(`${API_URL}/services`).then(r => setServices(r.data)).catch(() => {});
                return;
            }
            try {
                const data = JSON.parse(event.data);
                if (data.session_id) {
                  currentSessionId = data.session_id;
                  setAiSessionId(data.session_id);
                }
                if (data.error) {
                    const isRetry = data.error.includes('重试');
                    setAiTerminalOutput(prev => prev + (isRetry ? `\n警告: ${data.error}\n` : `\n[错误] ${data.error}\n`));
                } else if (data.content) {
                    setAiTerminalOutput(prev => prev + data.content);
                } else if (data.action) {
                    setAiTerminalOutput(prev => prev + `\n执行动作: ${data.action}\n`);
                } else if (data.action_result) {
                    setAiTerminalOutput(prev => prev + `\n📋 ${data.action_result.slice(0, 1500)}\n`);
                }
            } catch(e) {}
        };
        
        es.onerror = (e) => {
            if (es.readyState === EventSource.CLOSED) {
                // Depending on browser, it might auto-reconnect, but we handle it manually.
            }
            es.close();
            if (reconnectAttempts < 10) {
                reconnectAttempts++;
                setAiTerminalOutput(prev => prev + `\n⏳ 与 AI 服务器的连接已断开，正在尝试第 ${reconnectAttempts} 次恢复重连...\n`);
                setTimeout(() => connect(currentSessionId), 2000 * reconnectAttempts);
            } else {
                setAiTerminalOutput(prev => prev + '\n\n与 AI 服务器的连接已断开！如部署未完成，请刷新页面后重新发起部署。');
                setIsAiDeploying(false);
                axios.get(`${API_URL}/services`).then(r => setServices(r.data)).catch(() => {});
            }
        };
    };

    connect();
  };

  const sendAiDeployMessage = async () => {
    if (!aiSessionId || !aiChatInput.trim()) return;
    const msg = aiChatInput.trim();
    setAiChatInput('');
    setAiTerminalOutput(prev => prev + `\n[你] ${msg}\n`);
    try {
      await axios.post(`${API_URL}/deploy/ai-session/${aiSessionId}/message`, { message: msg });
    } catch (e) {
      setAiTerminalOutput(prev => prev + `\n⚠️ 发送失败: ${e.message}\n`);
    }
  };

  const handleRollback = async (v) => {
    if (!window.confirm(`确定回滚到版本 ${v} 吗？`)) return;
    try {
      await axios.post(`${API_URL}/deploy/${selectedServiceId}/rollback?version=${v}`);
      alert('回滚成功！');
    } catch (err) {
      alert(`回滚失败: ${err.response?.data?.detail || err.message}`);
    }
  };

  const resetAll = () => {
    setStep(1);
    setServiceName('');
    setFile(null);
    setAnalysis(null);
    setDeployPath('');
    setStartCommand('');
    setVersion('v1.0.0');
    setInstallMode('source');
    setPort('');
    setAutoFirewall(false);
    setProtectedFiles('*.db, *.sqlite3, config.yaml, data/, logs/, .env');
    setDbConfig({ db_type: '', db_host: '', db_port: '', db_name: '', db_user: '', db_password: '', db_url: '' });
    setShowDbConfig(false);
    setPreserveDbConfig(false);
    setResult(null);
    setSelectedExistingService(null);
    setDeployMode('upload');
    setServerFilePath('');
    setTargetHost({ host: '', ssh_port: 22, username: 'root', password: '', deploy_path: '' });
  };

  const recommendPort = async () => {
    try {
      const url = `${API_URL}/deploy/recommend-port${buildTarget() ? '?target=' + encodeURIComponent(buildTarget()) : ''}`;
      const res = await axios.get(url);
      if (res.data && res.data.port) {
        setPort(String(res.data.port));
      }
    } catch (e) {
      console.error('Failed to get free port:', e);
    }
  };

  const handleUploadScript = async () => {
    if (!scriptFile) return;
    setScriptUploading(true);
    const formData = new FormData();
    formData.append('file', scriptFile);
    try {
      await axios.post(`${API_URL}/scripts/upload`, formData);
      alert('脚本上传成功！');
      setScriptFile(null);
      fetchScripts();
    } catch (e) {
      alert('上传失败');
    } finally {
      setScriptUploading(false);
    }
  };

  const handleRunScript = async () => {
    if (!selectedScript) return;
    setScriptRunning(true);
    setScriptLogs([]);
    
    try {
      const res = await fetch(`${API_URL}/scripts/${selectedScript.id}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({ params: scriptParams })
      });
      
      if (!res.ok) {
        const errText = await res.text();
        setScriptLogs(prev => [...prev, `[System Error] HTTP ${res.status}: ${errText}`]);
        return;
      }
      
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop();
        
        for (const line of parts) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.substring(6));
              if (data.log) {
                setScriptLogs(prev => [...prev, data.log]);
              }
              if (data.done) {
                setScriptLogs(prev => [...prev, `[System] Script execution finished with code ${data.code}`]);
              }
            } catch (e) {}
          }
        }
      }
      if (buffer.startsWith('data: ')) {
        try {
          const data = JSON.parse(buffer.substring(6));
          if (data.log) setScriptLogs(prev => [...prev, data.log]);
          if (data.done) setScriptLogs(prev => [...prev, `[System] Script execution finished with code ${data.code}`]);
        } catch (e) {}
      }
    } catch (e) {
      setScriptLogs(prev => [...prev, `[System Error] ${e.message}`]);
    } finally {
      setScriptRunning(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Package size={22} color="var(--sp-primary)" /> 部署与源码管理</h2>
        
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap', padding: '0.5rem 0' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)' }}>目标主机 IP</span>
              <input className="form-control" placeholder="192.168.1.10" value={targetHost.host} onChange={e => setTargetHost({ ...targetHost, host: e.target.value })} style={{ width: 160 }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)' }}>SSH 端口</span>
              <input className="form-control" type="number" placeholder="22" value={targetHost.ssh_port} onChange={e => setTargetHost({ ...targetHost, ssh_port: e.target.value })} style={{ width: 90 }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)' }}>账号</span>
              <input className="form-control" placeholder="root" value={targetHost.username} onChange={e => setTargetHost({ ...targetHost, username: e.target.value })} style={{ width: 110 }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)' }}>密码</span>
              <input className="form-control" type="password" placeholder="密码" value={targetHost.password} onChange={e => setTargetHost({ ...targetHost, password: e.target.value })} style={{ width: 140 }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)' }}>部署路径(可选)</span>
              <input className="form-control" placeholder="/opt/services/..." value={targetHost.deploy_path} onChange={e => setTargetHost({ ...targetHost, deploy_path: e.target.value })} style={{ width: 180 }} />
            </div>
          </div>
          <div style={{ background: 'rgba(15, 23, 42,0.2)', padding: '0.3rem', borderRadius: '8px', display: 'flex', gap: '0.5rem' }}>
          <button 
            className={`btn ${activeTab === 'standard' ? 'btn-primary' : ''}`}
            style={{ background: activeTab === 'standard' ? '' : 'rgba(255,255,255,0.06)', border: activeTab === 'standard' ? '' : '1px solid rgba(255,255,255,0.1)', color: activeTab === 'standard' ? '' : 'var(--sp-text-muted)' }}
            onClick={() => setActiveTab('standard')}
          >
            常规上传与分析
          </button>
          <button 
            className={`btn ${activeTab === 'scripts' ? 'btn-primary' : ''}`}
            style={{ background: activeTab === 'scripts' ? '' : 'rgba(255,255,255,0.06)', border: activeTab === 'scripts' ? '' : '1px solid rgba(255,255,255,0.1)', color: activeTab === 'scripts' ? '' : 'var(--sp-text-muted)' }}
            onClick={() => setActiveTab('scripts')}
          >
            自定义交互式脚本
          </button>
          </div>
        </div>
      </div>

      {activeTab === 'standard' ? (
        <>
          <p style={{ marginBottom: '2rem' }}>上传源码包后系统自动分析项目类型，您确认后一键完成部署或升级。</p>

      {/* Step indicator */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '2rem' }}>
        {[
          { n: 1, label: '上传源码包' },
          { n: 2, label: '确认部署信息' },
          { n: 3, label: '部署完成' }
        ].map((s, i) => (
          <React.Fragment key={s.n}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem',
              color: step >= s.n ? 'var(--sp-primary)' : 'var(--sp-text-muted)',
              fontWeight: step === s.n ? 700 : 400
            }}>
              <div style={{
                width: 32, height: 32, borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: step >= s.n ? 'var(--sp-primary)' : 'rgba(255,255,255,0.1)',
                color: step >= s.n ? 'white' : 'var(--sp-text-muted)',
                fontSize: '0.875rem', fontWeight: 700
              }}>
                {step > s.n ? '✓' : s.n}
              </div>
              {s.label}
            </div>
            {i < 2 && <div style={{ flex: 1, height: 2, background: step > s.n ? 'var(--sp-primary)' : 'rgba(255,255,255,0.1)' }} />}
          </React.Fragment>
        ))}
      </div>

      {/* Step 1: Upload */}
      {step === 1 && (
        <div className="sp-card" style={{ padding: '2rem' }}>
          <h3 style={{ marginBottom: '1.5rem' }}>📤 第一步：提供部署包</h3>

          <div className="form-group">
            <label className="form-label">服务名称（选择已有服务为升级，输入新名称为新建）</label>
            <input type="text" className="form-control" placeholder="输入或选择服务名称" value={serviceName} onChange={e => handleServiceNameChange(e.target.value)} list="existing-services-list" />
            <datalist id="existing-services-list">
              {services.map(s => (
                <option key={s.id} value={s.name} label={`${s.install_mode || 'source'} | ${s.status || 'unknown'} | ${s.current_version || 'none'}`} />
              ))}
            </datalist>
            {selectedExistingService && (
              <div style={{ marginTop: '0.5rem', padding: '0.5rem 0.75rem', background: 'rgba(234,179,8,0.1)', border: '1px solid rgba(234,179,8,0.3)', borderRadius: '6px', fontSize: '0.8rem', color: 'var(--sp-warning)' }}>
                已识别为升级部署 | 模式: {selectedExistingService.install_mode || 'source'} | 路径: {selectedExistingService.deploy_path || '-'} | 版本: {selectedExistingService.current_version || 'none'}
              </div>
            )}
          </div>

          {/* Mode toggle */}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.5rem', marginBottom: '1rem', background: 'rgba(15, 23, 42,0.2)', padding: '0.3rem', borderRadius: '8px' }}>
            <button
              className={`btn ${deployMode === 'upload' ? 'btn-primary' : ''}`}
              style={{ flex: 1, background: deployMode === 'upload' ? '' : 'rgba(255,255,255,0.06)', border: deployMode === 'upload' ? '' : '1px solid rgba(255,255,255,0.1)', color: deployMode === 'upload' ? '' : 'var(--sp-text-muted)' }}
              onClick={() => setDeployMode('upload')}
            >
              📤 上传本地文件
            </button>
            <button
              className={`btn ${deployMode === 'path' ? 'btn-primary' : ''}`}
              style={{ flex: 1, background: deployMode === 'path' ? '' : 'rgba(255,255,255,0.06)', border: deployMode === 'path' ? '' : '1px solid rgba(255,255,255,0.1)', color: deployMode === 'path' ? '' : 'var(--sp-text-muted)' }}
              onClick={() => setDeployMode('path')}
            >
              📂 服务器已有包路径
            </button>
          </div>

          {deployMode === 'upload' ? (
            <div className="form-group">
              <label className="form-label">选择源码压缩包</label>
              <div
                className="file-drop-area"
                onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }}
                onDragLeave={e => e.currentTarget.classList.remove('drag-over')}
                onDrop={handleFileDrop}
                onClick={() => document.getElementById('smart-file-upload').click()}
              >
                <UploadCloud size={48} color="var(--sp-primary)" style={{ marginBottom: '1rem' }} />
                <h4>{file ? `已选择: ${file.name}` : '点击选择或拖拽文件至此处'}</h4>
                <p style={{ fontSize: '0.875rem' }}>支持 .zip / .tar.gz / .tgz 格式</p>
                <input type="file" id="smart-file-upload" accept=".zip,.tar.gz,.tgz" onChange={e => setFile(e.target.files[0])} style={{ display: 'none' }} />
              </div>
            </div>
          ) : (
            <div className="form-group">
              <label className="form-label">服务器上的包路径（目标服务器上已存在的 .zip / .tar.gz 文件绝对路径）</label>
              <input
                type="text"
                className="form-control"
                placeholder="例如: /tmp/myapp.zip 或 /home/user/deploy/app.tar.gz"
                value={serverFilePath}
                onChange={e => setServerFilePath(e.target.value)}
              />
              <small style={{ color: 'var(--sp-text-muted)', display: 'block', marginTop: '0.25rem' }}>
                包文件必须在所选目标服务器上已存在，AI 将直接使用该路径进行部署
              </small>
            </div>
          )}

          <button className="btn btn-primary" style={{ width: '100%', padding: '0.85rem', marginTop: '1.5rem', fontSize: '1rem' }}
            onClick={deployMode === 'upload' ? handleSmartUpload : handlePathAnalyze} disabled={uploading}>
            {uploading ? '分析中...' : (deployMode === 'upload' ? '上传并智能分析' : '分析服务器路径并部署')}
          </button>
        </div>
      )}

      {/* Step 2: Confirm */}
      {step === 2 && analysis && (
        <div className="sp-card" style={{ padding: '2rem' }}>
          <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Search size={18} color="var(--sp-primary)" /> 第二步：确认部署信息</h3>

          {/* Analysis result card */}
          <div style={{ padding: '1.5rem', background: 'rgba(13, 148, 136, 0.1)', border: '1px solid rgba(13, 148, 136, 0.3)', borderRadius: '8px', marginBottom: '2rem' }}>
            <h4 style={{ color: 'var(--sp-primary)', marginBottom: '1rem' }}>📋 系统分析结果</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <p><strong>服务名称：</strong>{analysis.service_name}</p>
              <p><strong>文件名：</strong>{analysis.filename}</p>
              <p><strong>检测到的语言：</strong><span className="badge badge-default">{analysis.language}</span></p>
              <p><strong>识别依据：</strong>{analysis.indicators.join(', ') || '无'}</p>
              <p><strong>推断原因：</strong>{analysis.command_reason}</p>
              <p><strong>部署模式：</strong>
                {analysis.is_upgrade ? (
                  <span className="badge badge-warning">升级（当前版本: {analysis.current_version || selectedExistingService?.current_version || 'unknown'}）</span>
                ) : (
                  <span className="badge badge-success">全新部署</span>
                )}
              </p>
            </div>
          </div>

          {/* Editable fields */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '1.5rem' }}>
            <div className="form-group">
              <label className="form-label">部署目录（系统已自动生成，可修改）</label>
              <input type="text" className="form-control" value={deployPath} onChange={e => setDeployPath(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">启动命令（系统已自动推断，可修改）</label>
              <input type="text" className="form-control" value={startCommand} onChange={e => setStartCommand(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">部署/管理模式</label>
              <select className="form-control" value={installMode} onChange={e => setInstallMode(e.target.value)}>
                <option value="source">源码原生 (systemd / PID 跟踪)</option>
                <option value="docker">Docker 容器 (docker compose 跟踪)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">版本号标签</label>
              <input type="text" className="form-control" placeholder="例如: v1.0.0" value={version} onChange={e => setVersion(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">启动端口</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input type="number" className="form-control" placeholder="例如: 8000" value={port} onChange={e => setPort(e.target.value)} />
                <button className="btn btn-outline" onClick={recommendPort} title="推荐未占用端口">
                  推荐
                </button>
              </div>
            </div>
            
            {analysis?.is_upgrade && (
              <div className="form-group" style={{ marginTop: '1rem' }}>
                <label className="form-label" style={{ color: 'var(--sp-warning)' }}>保留文件/目录 (升级时不被覆盖)</label>
                <input 
                  type="text" 
                  className="form-control" 
                  placeholder="例如: *.db, config.yaml, data/ (以逗号分隔)" 
                  value={protectedFiles} 
                  onChange={e => setProtectedFiles(e.target.value)} 
                />
                <small style={{ color: 'var(--sp-text-muted)', display: 'block', marginTop: '0.25rem' }}>
                  支持通配符。这些文件和目录在升级时将使用生产环境现有的文件，不会被新包中的同名文件覆盖。
                </small>
              </div>
            )}

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', marginTop: '1.5rem' }}>
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '0.5rem', margin: 0 }}>
                <input type="checkbox" checked={autoFirewall} onChange={e => setAutoFirewall(e.target.checked)} style={{ width: '1.2rem', height: '1.2rem' }} />
                自动放行防火墙 (Ubuntu)
              </label>
            </div>
          </div>

          {/* Database Config */}
          <div style={{ marginTop: '1.5rem', padding: '1rem', background: 'rgba(13, 148, 136,0.08)', border: '1px solid rgba(13, 148, 136,0.2)', borderRadius: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }} onClick={() => setShowDbConfig(!showDbConfig)}>
              <label style={{ color: 'var(--sp-primary-hover)', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
                🗄️ 数据库连接预配置 {dbConfig.db_type && <span style={{ fontWeight: 400, fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>（已配置: {dbConfig.db_type}://{dbConfig.db_host}:{dbConfig.db_port}/{dbConfig.db_name}）</span>}
              </label>
              <span style={{ color: 'var(--sp-text-muted)', fontSize: '0.8rem' }}>{showDbConfig ? '▲ 收起' : '▼ 展开'}</span>
            </div>
            {showDbConfig && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">数据库类型</label>
                  <select className="form-control" value={dbConfig.db_type} onChange={e => setDbConfig({...dbConfig, db_type: e.target.value})}>
                    <option value="">不配置</option>
                    <option value="mysql">MySQL</option>
                    <option value="postgresql">PostgreSQL</option>
                    <option value="sqlite">SQLite</option>
                    <option value="mongodb">MongoDB</option>
                    <option value="redis">Redis</option>
                    <option value="mariadb">MariaDB</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">主机地址</label>
                  <input type="text" className="form-control" placeholder="如: 127.0.0.1" value={dbConfig.db_host} onChange={e => setDbConfig({...dbConfig, db_host: e.target.value})} />
                </div>
                <div className="form-group">
                  <label className="form-label">端口</label>
                  <input type="text" className="form-control" placeholder="如: 3306" value={dbConfig.db_port} onChange={e => setDbConfig({...dbConfig, db_port: e.target.value})} />
                </div>
                <div className="form-group">
                  <label className="form-label">数据库名</label>
                  <input type="text" className="form-control" placeholder="如: mydb" value={dbConfig.db_name} onChange={e => setDbConfig({...dbConfig, db_name: e.target.value})} />
                </div>
                <div className="form-group">
                  <label className="form-label">用户名</label>
                  <input type="text" className="form-control" placeholder="如: root" value={dbConfig.db_user} onChange={e => setDbConfig({...dbConfig, db_user: e.target.value})} />
                </div>
                <div className="form-group">
                  <label className="form-label">密码</label>
                  <input type="password" className="form-control" placeholder="数据库密码" value={dbConfig.db_password} onChange={e => setDbConfig({...dbConfig, db_password: e.target.value})} />
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">完整连接URL（可选，填写后将优先使用）</label>
                  <input type="text" className="form-control" placeholder="如: mysql://user:pass@host:3306/dbname" value={dbConfig.db_url} onChange={e => setDbConfig({...dbConfig, db_url: e.target.value})} />
                </div>
              </div>
            )}
            <div style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" checked={preserveDbConfig} onChange={e => setPreserveDbConfig(e.target.checked)} style={{ width: '1.1rem', height: '1.1rem' }} />
              <label style={{ color: 'var(--sp-warning)', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 500 }} onClick={() => setPreserveDbConfig(!preserveDbConfig)}>
                🔒 不覆盖生产环境数据库配置（升级时保留现有配置文件，AI 仅检查不修改）
              </label>
            </div>
            <small style={{ color: 'var(--sp-text-muted)', display: 'block', marginTop: '0.5rem', fontSize: '0.75rem' }}>
              {preserveDbConfig 
                ? '🔒 已启用保护：AI 部署时将跳过数据库配置文件的修改，保留生产环境现有配置。' 
                : '配置后，AI 部署时将自动修改应用的数据库连接配置文件（.env, config.yaml 等）以连接此数据库。'}
            </small>
          </div>

          <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
            <button className="btn btn-outline" style={{ flex: 1, padding: '0.85rem', fontSize: '1rem' }} onClick={handleAIAnalyze} disabled={uploading}>
              {uploading ? '分析中...' : '✨ 让 AI 智能推断环境与保护名单'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
            <button className="btn btn-outline" onClick={() => setStep(1)} style={{ padding: '0.75rem 2rem' }} disabled={deploying}>
              ← 返回上一步
            </button>
            <button className="btn btn-primary" style={{ flex: 1, padding: '0.75rem', fontSize: '1rem' }}
              onClick={() => handleConfirmDeploy(analysis.is_upgrade ? 'upgrade' : 'new')} disabled={deploying}>
              {deploying ? '⏳ 部署中...' : (analysis.is_upgrade ? '⬆️ 确认升级部署' : '🆕 确认全新部署')}
            </button>
            <button className="btn" style={{ flex: 1.5, padding: '0.75rem', fontSize: '1rem', background: 'var(--sp-primary-hover)', color: 'white', border: 'none' }} onClick={handleAIDeploy} disabled={deploying}>
              <Bot size={16} style={{ marginRight: '0.4rem', verticalAlign: '-2px' }} />确认并由 AI 托管全自动部署
            </button>
          </div>
        </div>
      )}

      {/* Step AI Terminal */}
      {step === 4 && (
        <div className="sp-card" style={{ padding: '2rem' }}>
          <h3 style={{ marginBottom: '1rem', color: 'var(--sp-primary-hover)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Bot size={18} /> AI 全自动托管部署</h3>
          <p style={{ color: 'var(--sp-text-muted)', marginBottom: '1rem', fontSize: '0.9rem' }}>
            AI 运维助手已接管环境，具备环境预检、依赖安装、自动排障(最多5次重试)能力。您可在下方输入框随时纠正或指导 AI。
          </p>
          
          <div 
              ref={aiTerminalRef}
              style={{ 
              background: 'var(--sp-text-primary)', 
              color: 'var(--sp-border-strong)', 
              padding: '1rem', 
              borderRadius: '8px', 
              fontFamily: 'monospace',
              whiteSpace: 'pre-wrap',
              height: '500px',
              overflowY: 'auto',
              border: '1px solid var(--sp-border-strong)',
              fontSize: '0.85rem',
              lineHeight: 1.5
          }}>
              {aiTerminalOutput || '等待 AI 响应...'}
          </div>
          
          <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem' }}>
            <input
              className="form-control"
              placeholder={aiSessionId ? "输入消息纠正 AI 或给予指导..." : "等待 AI 会话建立..."}
              value={aiChatInput}
              onChange={e => setAiChatInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendAiDeployMessage();
                }
              }}
              disabled={!aiSessionId || isAiDeploying === false}
              style={{ fontSize: '0.9rem' }}
            />
            <button
              className="btn btn-outline"
              onClick={sendAiDeployMessage}
              disabled={!aiSessionId || !aiChatInput.trim()}
              style={{ padding: '0.5rem 1rem', whiteSpace: 'nowrap' }}
            >
              📤 发送
            </button>
          </div>
          
          <div style={{ marginTop: '1rem', display: 'flex', gap: '1rem' }}>
              <button 
                  className="btn btn-primary" 
                  onClick={() => {
                      setStep(3);
                      axios.get(`${API_URL}/services`).then(r => setServices(r.data)).catch(() => {});
                  }}
                  disabled={isAiDeploying}
              >
                  {isAiDeploying ? '部署进行中...' : '🎉 部署完成，进入完成页'}
              </button>
          </div>
        </div>
      )}

      {/* Step 3: Done */}
      {step === 3 && result && (
        <div className="sp-card" style={{ padding: '3rem', textAlign: 'center' }}>
          <CheckCircle size={64} color="var(--sp-success)" style={{ margin: '0 auto 1.5rem' }} />
          <h3 style={{ color: 'var(--sp-success)', marginBottom: '1rem' }}>🎉 部署完成！</h3>
          <p style={{ fontSize: '1.1rem', marginBottom: '2rem' }}>{result.message}</p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem' }}>
            <button className="btn btn-primary" onClick={resetAll}>
              <RefreshCw size={16} /> 继续部署其他服务
            </button>
          </div>
        </div>
      )}

      {/* History section */}
      <div className="sp-card" style={{ padding: '2rem', marginTop: '2rem' }}>
        <h3>📜 部署历史记录</h3>
        <div className="form-group" style={{ marginTop: '1rem', maxWidth: '400px' }}>
          <label className="form-label">选择服务查看历史</label>
          <select className="form-control" value={selectedServiceId} onChange={e => setSelectedServiceId(e.target.value)}>
            <option value="">-- 请选择服务 --</option>
            {services.map(s => <option key={s.id} value={s.id}>{s.name} ({s.language})</option>)}
          </select>
        </div>

        {selectedServiceId && history.length > 0 ? (
          <div style={{ overflowX: 'auto', marginTop: '1.5rem' }}>
            <table className="custom-table">
              <thead>
                <tr>
                  <th>版本</th>
                  <th>状态</th>
                  <th>部署时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, idx) => (
                  <tr key={idx}>
                    <td><span className="badge badge-default">{h.version}</span></td>
                    <td>
                      <span className={`badge badge-${h.status === 'success' ? 'success' : h.status === 'failed' ? 'danger' : 'warning'}`}>
                        {h.status === 'success' ? '成功' : h.status === 'failed' ? '失败' : '已上传'}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.875rem' }}>{bjTime(h.deployed_at)}</td>
                    <td>
                      {h.status === 'success' && (
                        <button className="btn btn-outline" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                          onClick={() => handleRollback(h.version)}>
                          <RotateCcw size={14} /> 回滚
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : selectedServiceId ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)' }}>
            <Clock size={48} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
            <p>当前服务暂无部署记录</p>
          </div>
        ) : null}
      </div>
      </>
      ) : (
        /* ================= Custom Scripts Tab ================= */
        <div style={{ display: 'flex', gap: '2rem', marginTop: '2rem' }}>
          
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div className="sp-card" style={{ padding: '1.5rem' }}>
              <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <UploadCloud size={20} /> 上传交互式升级脚本
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', marginBottom: '1rem' }}>
                系统会自动扫描您脚本中的 <code>read -p "提示词" 变量名</code> 指令，并在右侧生成交互表单。
              </p>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <input type="file" className="form-control" onChange={e => setScriptFile(e.target.files[0])} />
                <button className="btn btn-primary" onClick={handleUploadScript} disabled={scriptUploading || !scriptFile}>
                  {scriptUploading ? '上传中...' : '解析并保存'}
                </button>
              </div>
            </div>

            <div className="sp-card" style={{ padding: '1.5rem', flex: 1 }}>
              <h3 style={{ marginBottom: '1rem' }}>已保存的脚本</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {scripts.map(s => (
                  <div 
                    key={s.id} 
                    onClick={() => { setSelectedScript(s); setScriptParams({}); setScriptLogs([]); }}
                    style={{ 
                      padding: '1rem', background: selectedScript?.id === s.id ? 'rgba(13, 148, 136, 0.2)' : 'rgba(255,255,255,0.05)', 
                      border: selectedScript?.id === s.id ? '1px solid var(--sp-primary)' : '1px solid transparent',
                      borderRadius: '8px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between'
                    }}
                  >
                    <div>
                      <strong>{s.name}</strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)', marginTop: '0.2rem' }}>
                        包含 {s.parsed_params?.length || 0} 个交互参数
                      </div>
                    </div>
                  </div>
                ))}
                {scripts.length === 0 && <p style={{ color: 'var(--sp-text-muted)' }}>暂无自定义脚本。</p>}
              </div>
            </div>
          </div>

          <div style={{ flex: 1.5, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {selectedScript ? (
              <>
                <div className="sp-card" style={{ padding: '1.5rem' }}>
                  <h3 style={{ marginBottom: '1rem', color: 'var(--sp-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Zap size={18} /> 执行脚本: {selectedScript.name}</h3>
                  
                  {selectedScript.parsed_params && selectedScript.parsed_params.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                      {selectedScript.parsed_params.map(p => (
                        <div key={p.var} className="form-group">
                          <label className="form-label">{p.prompt} <span style={{color: 'var(--sp-text-muted)', fontSize: '0.8rem'}}>({p.var})</span></label>
                          <input 
                            type="text" 
                            className="form-control" 
                            value={scriptParams[p.var] || ''} 
                            onChange={e => setScriptParams({...scriptParams, [p.var]: e.target.value})} 
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ color: 'var(--sp-text-muted)', marginBottom: '1.5rem' }}>该脚本未检测到 `read -p` 交互参数，可直接执行。</p>
                  )}

                  <button className="btn btn-primary" onClick={handleRunScript} disabled={scriptRunning}>
                    {scriptRunning ? '▶ 脚本执行中...' : '▶ 注入参数并执行'}
                  </button>
                </div>

                <div className="sp-card" style={{ padding: '1rem', flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <h4 style={{ marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <RefreshCw size={16} className={scriptRunning ? 'animate-spin' : ''} />
                    执行输出控制台
                  </h4>
                  <div style={{ 
                    flex: 1, background: 'var(--sp-text-primary)', color: 'var(--sp-success)', fontFamily: 'monospace', 
                    padding: '1rem', borderRadius: '4px', overflowY: 'auto', minHeight: '300px', whiteSpace: 'pre-wrap', fontSize: '0.9rem' 
                  }}>
                    {scriptLogs.length === 0 ? <span style={{color: 'var(--sp-text-secondary)'}}>等待执行...</span> : scriptLogs.join('\n')}
                  </div>
                </div>
              </>
            ) : (
              <div className="sp-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                请先在左侧选择一个脚本以查看交互表单
              </div>
            )}
          </div>

        </div>
      )}
    </div>
  );
}
