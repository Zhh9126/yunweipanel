// 8 类中间件元数据（与后端 backend/constants/middleware_meta.py 的 MIDDLEWARE_META 对齐）
// category: service = 有守护进程（完整 systemd 生命周期）/ runtime = SDK/运行时（仅版本探测）
// 键顺序即类型展示顺序。

export const MIDDLEWARE_TYPES = [
  {
    type: 'nginx',
    label: 'Nginx',
    category: 'service',
    defaultVersion: '1.22.0',
    defaultPort: 80,
    resourceGlob: 'nginx-*.tar.gz',
    install: 'compile',
  },
  {
    type: 'redis',
    label: 'Redis',
    category: 'service',
    defaultVersion: '6.2.6',
    defaultPort: 6379,
    resourceGlob: 'redis-*.tar.gz',
    install: 'compile',
  },
  {
    type: 'mongo',
    label: 'MongoDB',
    category: 'service',
    defaultVersion: '5.0.8',
    defaultPort: 27017,
    resourceGlob: 'mongodb-linux-x86_64-*.tgz',
    install: 'extract',
  },
  {
    type: 'minio',
    label: 'MinIO',
    category: 'service',
    defaultVersion: 'RELEASE.2022-02-05',
    defaultPort: 9000,
    consolePort: 9001,
    resourceGlob: 'minio',
    install: 'binary',
  },
  {
    type: 'tomcat',
    label: 'Tomcat',
    category: 'service',
    defaultVersion: '10.0.23',
    defaultPort: 8080,
    resourceGlob: 'apache-tomcat-*.tar.gz',
    install: 'extract',
    tomcatVersions: ['8.5.81', '9.0.65', '10.0.23'],
  },
  {
    type: 'jdk',
    label: 'JDK',
    category: 'runtime',
    defaultVersion: '11.0.13',
    resourceGlob: 'jdk-*linux-x64*.tar.gz',
    install: 'extract',
  },
  {
    type: 'nodejs',
    label: 'Node.js',
    category: 'runtime',
    defaultVersion: '16.14.0',
    resourceGlob: 'node-v*-linux-x64.tar.xz',
    install: 'extract',
  },
  {
    type: 'python',
    label: 'Python',
    category: 'runtime',
    defaultVersion: '3.10.2',
    resourceGlob: 'Python-*.tgz',
    install: 'compile',
  },
];

// 按 type 查元数据
export const MIDDLEWARE_META = MIDDLEWARE_TYPES.reduce((acc, item) => {
  acc[item.type] = item;
  return acc;
}, {});

// 类型 -> 展示名
export const TYPE_LABEL = MIDDLEWARE_TYPES.reduce((acc, item) => {
  acc[item.type] = item.label;
  return acc;
}, {});

// 是否为 service 型（有启停/重启/日志）
export const isServiceType = (type) =>
  MIDDLEWARE_META[type]?.category === 'service';

// 是否为 runtime 型（无守护进程，仅版本探测）
export const isRuntimeType = (type) =>
  MIDDLEWARE_META[type]?.category === 'runtime';

// --------------------------------------------------------------------------- //
// 路径默认值（与后端 backend/constants/middleware_meta.py 对齐）
// 软件安装路径：/opt/service-panel/middleware/<type>-<name>（多实例隔离）
// 数据目录：<软件路径>/data
// --------------------------------------------------------------------------- //
export const softwarePathDefault = (type, name) =>
  `/opt/service-panel/middleware/${type}-${name}`;

export const dataDirDefault = (type, name) =>
  `${softwarePathDefault(type, name)}/data`;
