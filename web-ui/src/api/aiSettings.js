import axios from 'axios';

const API_URL = '/api';

/**
 * AI 设置 API（对应后端 GET/PUT /api/ai/settings）。
 * 返回/提交的字段说明见后端 LLMConfig 文档：
 *  - ai_enabled      总开关
 *  - ai_mode         "remote" | "local"
 *  - local_endpoint / local_model / local_key / local_timeout
 *  - remote_endpoint / remote_key / remote_model
 *  - fallback        "none" | "local" | "remote"
 * 注意：远程 API Key 在读取时已被后端脱敏（仅返回是否已设置），保存时若留空则不覆盖已有值。
 */

export async function getAISettings() {
  const res = await axios.get(`${API_URL}/ai/settings`);
  return res.data;
}

export async function saveAISettings(data) {
  const res = await axios.put(`${API_URL}/ai/settings`, data);
  return res.data;
}
