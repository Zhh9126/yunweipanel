import React, { useState, useRef } from 'react';
import axios from 'axios';
import { Upload, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import Button from '../ui/Button';
import { parsePackageVersion } from '../../utils/parseMiddlewareVersion';

const API_URL = '/api';

/**
 * 安装包上传组件：选类型 + 版本 + 文件，POST 到 /api/middleware/resources。
 * 成功后回调 onUploaded(info)，便于父组件刷新「资源是否已上传」状态。
 * 选文件时自动按文件名回填版本号（R2）：若解析到版本则回调 onVersionParsed(version)。
 */
export default function ResourceUploader({ type, version, onUploaded, onVersionParsed, compact = false }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState(null); // {type:'ok'|'err', text}
  const inputRef = useRef(null);

  const handleFileChange = (e) => {
    setMsg(null);
    const f = e.target.files && e.target.files[0];
    setFile(f || null);
    // 选文件即尝试从文件名解析版本，回填父表单版本输入框（R2）
    if (f && type && onVersionParsed) {
      const parsed = parsePackageVersion(type, f.name);
      if (parsed) onVersionParsed(parsed);
    }
  };

  const handleUpload = async () => {
    if (!type || !version) {
      setMsg({ type: 'err', text: '请先选择类型与版本' });
      return;
    }
    if (!file) {
      setMsg({ type: 'err', text: '请选择安装包文件' });
      return;
    }
    setUploading(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append('type', type);
      form.append('version', version);
      form.append('file', file);
      const res = await axios.post(`${API_URL}/middleware/resources`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data && res.data.code === 0) {
        setMsg({ type: 'ok', text: `已上传 ${file.name}` });
        if (onUploaded) onUploaded(res.data.data);
        setFile(null);
        if (inputRef.current) inputRef.current.value = '';
      } else {
        setMsg({ type: 'err', text: res.data?.message || '上传失败' });
      }
    } catch (e) {
      setMsg({
        type: 'err',
        text: e.response?.data?.message || e.message || '上传失败',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      style={{
        border: '1px dashed var(--sp-border, #cbd5e1)',
        borderRadius: 'var(--sp-radius-md)',
        padding: 'var(--sp-space-md)',
        background: 'var(--sp-bg-subtle, #f8fafc)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 'var(--sp-fs-sm)',
          color: 'var(--sp-text-secondary)',
          marginBottom: 8,
        }}
      >
        <Upload size={15} />
        <span>
          上传安装包（{type || '?'} / {version || '?'}）：
          <code style={{ marginLeft: 4, fontSize: 'var(--sp-fs-xs)' }}>
            {META_GLOB(type)}
          </code>
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input
          ref={inputRef}
          type="file"
          onChange={handleFileChange}
          style={{ fontSize: 'var(--sp-fs-sm)', maxWidth: 260 }}
        />
        <Button
          size={compact ? 'compact' : 'default'}
          variant="primary"
          icon={uploading ? <Loader2 size={14} className="sp-spin" /> : <Upload size={14} />}
          disabled={uploading}
          onClick={handleUpload}
        >
          {uploading ? '上传中…' : '上传'}
        </Button>
        {msg?.type === 'ok' && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--sp-success)', fontSize: 'var(--sp-fs-sm)' }}>
            <CheckCircle2 size={14} /> {msg.text}
          </span>
        )}
        {msg?.type === 'err' && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--sp-error)', fontSize: 'var(--sp-fs-sm)' }}>
            <AlertCircle size={14} /> {msg.text}
          </span>
        )}
      </div>
    </div>
  );
}

// 仅用于提示的文件名通配（避免循环依赖，本地映射）
function META_GLOB(type) {
  const map = {
    nginx: 'nginx-*.tar.gz',
    redis: 'redis-*.tar.gz',
    mongo: 'mongodb-linux-x86_64-*.tgz',
    minio: 'minio',
    tomcat: 'apache-tomcat-*.tar.gz',
    jdk: 'jdk-*linux-x64*.tar.gz',
    nodejs: 'node-v*-linux-x64.tar.xz',
    python: 'Python-*.tgz',
  };
  return map[type] || '安装包';
}
