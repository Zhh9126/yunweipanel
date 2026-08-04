import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  FolderArchive,
  Search,
  Package,
  Download,
  RefreshCw,
  FileMinus,
  FileCheck,
  Filter,
  Folder,
  UploadCloud,
  FolderOpen,
  Monitor,
  Laptop,
  CheckCircle2,
} from 'lucide-react';
import JSZip from 'jszip';

const API_URL = '/api';

function formatSize(bytes) {
  if (bytes == null || Number.isNaN(bytes)) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function Packaging() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);

  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [customExcludes, setCustomExcludes] = useState('');
  const [packaging, setPackaging] = useState(false);
  const [packageResult, setPackageResult] = useState(null);

  const [mainTab, setMainTab] = useState('server'); // 'server' | 'client'
  
  // 使用 useRef 保存文件对象，避免大文件列表放入 state 导致 React 卡死
  const clientFilesRef = useRef([]);
  const [clientFilesMeta, setClientFilesMeta] = useState(null);
  
  const [clientProgress, setClientProgress] = useState(0);
  const [clientResult, setClientResult] = useState(null);
  const [clientUploading, setClientUploading] = useState(false);

  const handleClientFolderSelect = (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    clientFilesRef.current = Array.from(files);
    setClientFilesMeta({
      count: files.length,
      rootName: files[0].webkitRelativePath.split('/')[0] || 'upload'
    });
    setClientResult(null);
    setClientProgress(0);
  };

  const handleClientPackage = async () => {
    const files = clientFilesRef.current;
    if (!files || files.length === 0) return;
    
    setClientUploading(true);
    setClientProgress(10);
    
    try {
      const zip = new JSZip();
      let count = 0;
      
      // 在主线程处理 6 万个文件可能导致卡顿，所以通过 setTimeout 切片执行可避免卡死
      await new Promise(resolve => setTimeout(resolve, 100));
      
      for (const f of files) {
        if (f.webkitRelativePath.includes('node_modules/') || f.webkitRelativePath.includes('.git/')) {
          continue;
        }
        zip.file(f.webkitRelativePath, f);
        count++;
      }
      
      if (count === 0) throw new Error("没有有效文件可打包");
      
      setClientProgress(40);
      const content = await zip.generateAsync({ type: 'blob' }, (metadata) => {
        setClientProgress(40 + metadata.percent * 0.4);
      });
      
      setClientProgress(85);
      const formData = new FormData();
      const folderName = clientFilesMeta?.rootName || 'upload';
      formData.append('file', content, `${folderName}_client.zip`);
      
      const res = await axios.post(`${API_URL}/package/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      
      setClientResult(res.data);
      setClientProgress(100);
    } catch (err) {
      alert(`客户端打包上传失败: ${err.message}`);
      setClientProgress(0);
    } finally {
      setClientUploading(false);
    }
  };

  const fetchProjects = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${API_URL}/package/workspace`);
      setProjects(res.data || []);
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
      setProjects([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const handleSelect = async (project) => {
    setSelected(project);
    setPackageResult(null);
    setPreview(null);
    setPreviewing(true);
    try {
      const res = await axios.get(`${API_URL}/package/preview`, {
        params: { project_name: project.name },
      });
      setPreview(res.data);
    } catch (err) {
      alert(`预览失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setPreviewing(false);
    }
  };

  const handleCreate = async () => {
    if (!selected) return;
    setPackaging(true);
    setPackageResult(null);
    try {
      const res = await axios.post(`${API_URL}/package/create`, null, {
        params: {
          project_name: selected.name,
          custom_excludes: customExcludes.trim() || undefined,
        },
      });
      setPackageResult(res.data);
    } catch (err) {
      alert(`打包失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setPackaging(false);
    }
  };

  const filtered = projects.filter((p) => {
    const q = search.toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.language || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="animate-fade-in">
      <h2>📁 源码打包预览</h2>
      <p style={{ marginBottom: '2rem' }}>
        扫描工作区项目，按语言规则与 .gitignore 预览将要打包的内容，生成干净的部署 zip。或者直接选择本地文件夹打包上传。
      </p>

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }}>
        <button className={`btn ${mainTab === 'server' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setMainTab('server')} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Monitor size={16} /> 服务器工作区打包</button>
        <button className={`btn ${mainTab === 'client' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setMainTab('client')} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Laptop size={16} /> 客户端本地打包上传</button>
      </div>

      {mainTab === 'server' ? (
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Left: project list */}
        <div className="sp-card" style={{ padding: '1.25rem', minHeight: 480 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>工作区项目</h3>
            <button
              className="btn btn-outline"
              style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem' }}
              onClick={fetchProjects}
              title="刷新列表"
            >
              <RefreshCw size={14} />
            </button>
          </div>

          <div style={{ position: 'relative', marginBottom: '1rem' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--sp-text-muted)',
              }}
            />
            <input
              type="text"
              className="form-control"
              style={{ paddingLeft: '2.25rem' }}
              placeholder="搜索项目名 / 语言"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <p style={{ fontSize: '0.875rem' }}>扫描中...</p>
          ) : error ? (
            <div style={{ padding: '1rem', color: 'var(--sp-error)', fontSize: '0.875rem' }}>
              {error}
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 0.5rem', color: 'var(--sp-text-muted)' }}>
              <Folder size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.5 }} />
              <p style={{ fontSize: '0.875rem' }}>未找到可打包项目</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 520, overflowY: 'auto' }}>
              {filtered.map((p) => {
                const active = selected?.name === p.name;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleSelect(p)}
                    style={{
                      textAlign: 'left',
                      padding: '0.75rem 0.9rem',
                      borderRadius: 8,
                      border: active
                        ? '1px solid rgba(13, 148, 136, 0.5)'
                        : '1px solid transparent',
                      background: active ? 'rgba(13, 148, 136, 0.15)' : 'var(--sp-bg-secondary)',
                      color: 'var(--sp-text-primary)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 4 }}>{p.name}</div>
                    <span className="badge badge-default" style={{ fontSize: '0.7rem' }}>
                      {p.language || '未知'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: preview & package */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {!selected ? (
            <div className="sp-card" style={{ padding: '3rem', textAlign: 'center' }}>
              <FolderArchive size={48} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
              <p>请从左侧选择一个工作区项目，系统将自动预览打包内容。</p>
            </div>
          ) : previewing ? (
            <div className="sp-card" style={{ padding: '3rem', textAlign: 'center' }}>
              <p>正在分析「{selected.name}」的文件结构...</p>
            </div>
          ) : preview ? (
            <>
              <div className="card-grid">
                <div className="sp-card stat-card">
                  <span className="stat-title">语言类型</span>
                  <span className="stat-value" style={{ fontSize: '1.5rem' }}>{preview.language}</span>
                </div>
                <div className="sp-card stat-card" style={{ borderLeft: '4px solid var(--sp-success)' }}>
                  <span className="stat-title">
                    <FileCheck size={14} style={{ verticalAlign: 'middle' }} /> 将打包
                  </span>
                  <span className="stat-value" style={{ color: 'var(--sp-success)', fontSize: '1.5rem' }}>
                    {preview.included_count}
                  </span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>
                    {formatSize(preview.included_size)}
                  </span>
                </div>
                <div className="sp-card stat-card" style={{ borderLeft: '4px solid var(--sp-warning)' }}>
                  <span className="stat-title">
                    <FileMinus size={14} style={{ verticalAlign: 'middle' }} /> 已排除
                  </span>
                  <span className="stat-value" style={{ color: 'var(--sp-warning)', fontSize: '1.5rem' }}>
                    {preview.excluded_count}
                  </span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>
                    {formatSize(preview.excluded_size)}
                  </span>
                </div>
              </div>

              <div className="sp-card" style={{ padding: '1.5rem' }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Package size={18} /> 生成部署包
                </h3>
                <p style={{ fontSize: '0.875rem', marginBottom: '1rem' }}>
                  项目：<strong style={{ color: 'var(--sp-text-primary)' }}>{preview.project_name}</strong>
                  ，将排除 node_modules、venv、target 等依赖与构建产物，以及 .gitignore 规则。
                </p>

                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Filter size={14} /> 额外排除规则（可选，逗号分隔）
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="例如: docs, *.md, examples"
                    value={customExcludes}
                    onChange={(e) => setCustomExcludes(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary"
                    onClick={handleCreate}
                    disabled={packaging}
                    style={{ padding: '0.75rem 1.5rem' }}
                  >
                    {packaging ? '打包中...' : <><Package size={15} style={{ marginRight: '0.4rem', verticalAlign: '-2px' }} />创建干净部署包</>}
                  </button>
                  <button
                    className="btn btn-outline"
                    onClick={() => handleSelect(selected)}
                    disabled={previewing}
                  >
                    <RefreshCw size={14} /> 重新预览
                  </button>
                </div>

                {packageResult && (
                  <div
                    style={{
                      marginTop: '1.5rem',
                      padding: '1.25rem',
                      background: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.35)',
                      borderRadius: 8,
                    }}
                  >
                    <h4 style={{ color: 'var(--sp-success)', marginBottom: '0.75rem' }}>
                      {packageResult.message}
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.875rem', marginBottom: '1rem' }}>
                      <p>文件名：{packageResult.zip_filename}</p>
                      <p>包大小：{formatSize(packageResult.zip_size)}</p>
                      <p>包含文件：{packageResult.included_count}</p>
                      <p>排除项：{packageResult.excluded_count}</p>
                    </div>
                    <a
                      href={packageResult.download_url}
                      className="btn btn-primary"
                      style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      download
                    >
                      <Download size={16} /> 下载 {packageResult.zip_filename}
                    </a>
                  </div>
                )}
              </div>

              <div className="sp-card" style={{ padding: '1.5rem' }}>
                <h3>🚫 排除项 Top（按体积）</h3>
                {preview.excluded_top?.length > 0 ? (
                  <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                    <table className="custom-table">
                      <thead>
                        <tr>
                          <th>路径</th>
                          <th>类型</th>
                          <th>大小</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.excluded_top.map((item) => (
                          <tr key={`${item.type}-${item.path}`}>
                            <td style={{ fontSize: '0.85rem', wordBreak: 'break-all' }}>{item.path}</td>
                            <td>
                              <span className="badge badge-default">
                                {item.type === 'dir' ? '目录' : '文件'}
                              </span>
                            </td>
                            <td>{formatSize(item.size)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p style={{ fontSize: '0.875rem' }}>没有明显的大体积排除项。</p>
                )}
              </div>

              <div className="sp-card" style={{ padding: '1.5rem' }}>
                <h3>📋 已应用的排除规则</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {(preview.rules_applied || []).map((rule, idx) => (
                    <span
                      key={`${rule}-${idx}`}
                      className="badge badge-default"
                      style={{ fontSize: '0.75rem', fontWeight: 400 }}
                    >
                      {rule}
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
      ) : (
        <div className="sp-card" style={{ padding: '3rem', maxWidth: '800px', margin: '0 auto' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
            <UploadCloud size={24} color="var(--sp-primary)" /> 从本地上传并打包
          </h3>
          <p style={{ marginBottom: '2rem' }}>请选择您电脑上的项目文件夹。系统会在浏览器中自动排除 node_modules 和 .git，并压缩为 zip 包后上传到服务器。</p>
          
          <div style={{ border: '2px dashed var(--sp-border-base)', padding: '3rem', textAlign: 'center', borderRadius: '12px', marginBottom: '2rem' }}>
            <FolderOpen size={48} style={{ margin: '0 auto 1rem', color: 'var(--sp-text-muted)' }} />
            <input 
              type="file" 
              webkitdirectory="true" 
              directory="true" 
              onChange={handleClientFolderSelect} 
              style={{ display: 'block', margin: '0 auto', color: 'var(--sp-text-primary)' }}
            />
            {clientFilesMeta && (
              <p style={{ marginTop: '1rem', color: 'var(--sp-success)' }}>已选择: <strong>{clientFilesMeta.rootName}</strong> ({clientFilesMeta.count} 个文件)</p>
            )}
          </div>

          <button 
            className="btn btn-primary" 
            style={{ width: '100%', padding: '1rem', fontSize: '1.1rem' }} 
            onClick={handleClientPackage}
            disabled={!clientFilesMeta || clientUploading}
          >
            {clientUploading ? `打包上传中... ${Math.round(clientProgress)}%` : '开始打包并上传'}
          </button>
          
          {clientUploading && (
            <div style={{ marginTop: '1rem', height: '6px', background: 'var(--sp-border-base)', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{ height: '100%', background: 'var(--sp-primary)', width: `${clientProgress}%`, transition: 'width 0.2s' }}></div>
            </div>
          )}

          {clientResult && (
            <div style={{ marginTop: '2rem', padding: '1.5rem', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: 8 }}>
              <h4 style={{ color: 'var(--sp-success)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><CheckCircle2 size={18} /> {clientResult.message}</h4>
              <p>服务器保存路径: <code>{clientResult.zip_path}</code></p>
              <p>大小: {formatSize(clientResult.size)}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
