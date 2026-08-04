// 中间件安装包文件名 → 版本号解析（与后端 backend/utils/middleware_version.py 的
// parse_package_version 保持等价的正则与归一化逻辑）。
// 8 类：nginx / redis / mongo / minio / tomcat / jdk / nodejs / python。
// jdk 的版本段「_」归一为「.」；minio 保留 RELEASE.xxx 形态。

const VERSION_PATTERNS = {
  nginx: /nginx-(\d+\.\d+\.\d+)/,
  redis: /redis-(\d+\.\d+\.\d+)/,
  mongo: /mongodb-linux-x86_64-(\d+\.\d+\.\d+)/,
  tomcat: /apache-tomcat-(\d+\.\d+\.\d+)/,
  nodejs: /node-v(\d+\.\d+\.\d+)/,
  python: /Python-(\d+\.\d+\.\d+)/,
  minio: /(RELEASE\.[\d.\-]+|RELEASE\.[\w\-]+)/,
  jdk: /jdk-(\d[\d._]*\d)/,
};

/**
 * 从安装包文件名解析版本号。
 * @param {string} type 中间件类型（8 类之一）
 * @param {string} filename 安装包文件名
 * @returns {string|null} 解析到的版本号；无法识别返回 null
 */
export function parsePackageVersion(type, filename) {
  if (!filename) return null;
  const pattern = VERSION_PATTERNS[type];
  if (!pattern) return null;
  const match = filename.match(pattern);
  if (!match) return null;
  let version = match[1];
  if (type === 'jdk') {
    // jdk-11_0_13 → 11.0.13（仅保留主.次.补丁等数字段）
    version = version.replace(/_/g, '.');
    const seg = version.match(/^(\d+(?:\.\d+)*)/);
    if (seg) version = seg[1];
  }
  return version;
}

export default parsePackageVersion;
